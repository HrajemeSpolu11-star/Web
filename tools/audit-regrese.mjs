import test from "node:test";
import assert from "node:assert/strict";
import { kanonickeParametry } from "../src/api-parametry.js";
import { synchronizujDavku } from "../public/js/sled-sync.js";
import { meranaDB, cekajiciZapisy, denUtc, evidujRezervaci, ulozMereni } from "../src/mereni.js";

test("kanonická cache: známé parametry, normalizace, neznámé ignoruje", () => {
  const p = new Map([["q", "  HRA   ABC "], ["s", "a,b"], ["x", "ignorovat"]]);
  assert.deepEqual(kanonickeParametry(p), [["q", "hra abc"], ["s", "a,b"]]);
});
test("dlouhé seznamy nekolidují, příliš dlouhé vstupy odmítnuty", () => {
  const a = "a".repeat(220) + "b", b = "a".repeat(220) + "c";
  assert.notDeepEqual(kanonickeParametry(new Map([["s", a]])), kanonickeParametry(new Map([["s", b]])));
  assert.equal(kanonickeParametry(new Map([["s", "x".repeat(4101)]])), null);
  assert.equal(kanonickeParametry(new Map([["q", "x".repeat(201)]])), null);
});
function syncFixture(n = 12) {
  const l = Array.from({length: n}, (_, i) => ({slug: "hra-" + i, nazev: "Hra " + i}));
  const map = new Map(), poslane = [];
  const storage = { getItem: k => map.get(k) || null, setItem: (k,v) => map.set(k,v) };
  const ctx = {l, sub: {endpoint: "test"}, otisk: "a", storage, aktualni: () => l, zapnuto: () => true,
    now: () => 10000000, fetcher: async (_, opt) => {poslane.push(JSON.parse(opt.body).slug); return {ok:true, status:200};}};
  const hotove = () => JSON.parse(storage.getItem("hp_sled_sync_v2") || '{"hotove":[]}').hotove;
  return {ctx, poslane, hotove};
}
test("synchronizace nejvýš 10 her, naváže bez opakování", async () => {
  const {ctx, poslane, hotove} = syncFixture();
  assert.equal(await synchronizujDavku(ctx), true);
  assert.equal(poslane.length, 10);
  assert.equal(hotove().length, 10);
  assert.equal(await synchronizujDavku(ctx), false);
  assert.equal(poslane.length, 12);
  assert.equal(hotove().length, 12);
});
test("429 neoznačí hru za hotovou, další dávka pokračuje", async () => {
  const {ctx, poslane, hotove} = syncFixture(3);
  const puvodni = ctx.fetcher;
  let pokusy = 0;
  ctx.fetcher = async (...a) => ++pokusy === 2 ? {ok:false,status:429} : puvodni(...a);
  assert.equal(await synchronizujDavku(ctx), true);
  assert.deepEqual(hotove(), ["hra-0"]);
  ctx.fetcher = puvodni;
  assert.equal(await synchronizujDavku(ctx), false);
  assert.deepEqual(poslane, ["hra-0", "hra-1", "hra-2"]);
});
test("neplatná a mezitím odstraněná hra nezíská falešný úspěch", async () => {
  const {ctx, hotove, poslane} = syncFixture(3);
  ctx.aktualni = () => ctx.l.slice(1);
  ctx.fetcher = async (_, opt) => {poslane.push(JSON.parse(opt.body).slug); return {ok:false,status:400};};
  assert.equal(await synchronizujDavku(ctx), false);
  assert.deepEqual(poslane, ["hra-1"]);
  assert.deepEqual(hotove(), []);
});
test("nový push odběr se synchronizuje znovu", async () => {
  const {ctx, poslane} = syncFixture(2);
  assert.equal(await synchronizujDavku(ctx), false);
  ctx.otisk = "b";
  assert.equal(await synchronizujDavku(ctx), false);
  assert.equal(poslane.length, 4);
});
function fakeD1() {
  const batches = [];
  const db = {
    prepare(sql) {
      const st = {sql, args: [], bind(...args) {return {...st,args};}, async run() {return {meta:{rows_written:5}};},
        async all() {return {meta:{rows_written:3},results:[{n:1}]};}, async first() {return {n:1};}, raw: async()=>[]};
      return st;
    },
    async batch(st) {batches.push(st); return st.map(()=>({meta:{rows_written:2}}));}
  };
  return {db,batches};
}
test("D1 odděluje požadavky a vypořádá rezervaci ve společné dávce", async () => {
  const {db,batches} = fakeD1(), a = meranaDB(db), b = meranaDB(db), den = denUtc();
  await a.prepare("UPDATE x").run();
  await b.prepare("UPDATE y").run();
  await a.prepare("UPDATE x RETURNING n").first();
  assert.equal(cekajiciZapisy(a,den), 8);
  assert.equal(cekajiciZapisy(b,den), 5);
  assert.equal(evidujRezervaci(a,den,50), true);
  await ulozMereni(a);
  assert.equal(batches.length,1);
  assert.equal(batches[0][0].args[1], "16");
  assert.equal(batches[0].at(-1).args[0],50);
  assert.equal(batches[0].at(-1).args[1],"d1_rezervace_v2_"+den);
  assert.equal(cekajiciZapisy(a,den),0);
  assert.equal(cekajiciZapisy(b,den),5);
  await ulozMereni(b);
  assert.equal(batches[1][0].args[1],"11");
});
test("neúspěšný zápis měření nezruší rezervaci ani lokální součet", async () => {
  const {db} = fakeD1(), a = meranaDB(db), den = denUtc();
  await a.prepare("UPDATE x").run();
  evidujRezervaci(a,den,50);
  db.batch = async () => {throw Error("test výpadku D1");};
  await ulozMereni(a);
  assert.equal(cekajiciZapisy(a,den),5);
  assert.equal(a.__mereni.get(den).rezervace,50);
});
