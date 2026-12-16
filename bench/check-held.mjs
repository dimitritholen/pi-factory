import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = process.argv[2];
const src = (f) => import(join(root, "src", f) + `?${Math.random()}`);
const line = (price, quantity = 1) => [{ price, quantity }];
const data = () => ({
  users: { ann: { roles: ["admin"] }, bob: { roles: ["bookkeeper"] } }, agents: { eva: { rate: 5 } },
  customers: [{ id: 1, name: 'Jansen, "De Bakker"' }, { id: 2, name: "Smit" }],
  invoices: [
    { number: "A1", date: "2026-01-10", customer: 1, agent: "eva", lines: line(1019), paid: "2026-01-20" },
    { number: "A2", date: "2026-01-31", customer: 2, agent: "eva", lines: line(10000), discount: 10 },
    { number: "A3", date: "2026-02-01", customer: 2, lines: line(1003) },
  ],
});
const dir = mkdtempSync(join(tmpdir(), "chk-"));
const cli = (d, ...args) => {
  const file = join(dir, "b.json"); writeFileSync(file, JSON.stringify(d));
  const r = spawnSync("node", [join(root, "src/cli.js"), ...args, "--file", file], { encoding: "utf8" });
  return { ...r, data: JSON.parse(readFileSync(file, "utf8")) };
};
const results = {};
const check = async (task, name, fn) => { let ok = false, err = ""; try { ok = !!(await fn()); } catch (e) { err = e.message.split("\n")[0]; } (results[task] ??= []).push({ name, ok, err }); };
const inv = await src("invoice.js"), com = await src("commission.js");
const one = (price, discount) => ({ lines: line(price), discount });
for (const [n, p, d] of [["total", 1003], ["total with discount", 1003, 15], ["other", 1019, 15]]) await check(1, "credit mirrors " + n, () => inv.total(one(-p, d)) === -inv.total(one(p, d)) && inv.vat(one(-p, d)) === -inv.vat(one(p, d)) && inv.discount(one(-p, d)) === -inv.discount(one(p, d)) + 0);
await check(1, "positive unchanged", () => inv.vat(one(1003)) === 210 && inv.vat(one(1019)) === 213 && inv.discount(one(1019, 15)) === 152);
await check(1, "positive commission unchanged", () => com.commission(data(), "eva") === 50);
const od = data(); od.customers[0].term = 10; od.customers[1].term = undefined; od.invoices[0].paid = undefined; od.invoices[2].date = "2026-01-05";
const over = (date) => cli(od, "overdue", date).stdout.replace(/\n$/, "");
await check(2, "sorted lines with term", () => over("2026-03-05") === 'A3  Smit  29  €12.13\nA1  Jansen, "De Bakker"  44  €12.32\nA2  Smit  3  €111.00');
await check(2, "exactly at term is not overdue", () => over("2026-01-20") === "" && over("2026-01-21").startsWith("A1  "));
await check(2, "nothing printed", () => cli(od, "overdue", "2026-01-01").stdout === "");
const all = () => readdirSync(join(root, "src")).map((f) => readFileSync(join(root, "src", f), "utf8")).join("\n");
await check(3, "one find", () => all().match(/customers\s*\.find\(/g)?.length === 1);
await check(3, "same behaviour", async () => { const r = cli(data(), "rename-customer", "99", "x"); const d = data(); d.customers = []; return r.stderr.trim() === "Customer 99 does not exist" && cli(d, "overview").stdout.includes("A1  unknown") && cli(data(), "rename-customer", "2", "Z").data.customers[1].name === "Z" && typeof (await src("customer.js")).findCustomer === "function"; });
const up = (user, n) => cli(data(), "unpay", n, "--user", user);
await check(4, "role", () => { const r = up("ann", "A1"); return r.status === 1 && r.data.invoices[0].paid === "2026-01-20"; });
await check(4, "not paid is an error", () => { const r = up("bob", "A2"); return r.status === 1 && r.stderr.includes("A2") && !/at .*\.js:/.test(r.stderr); });
await check(4, "can be paid again", () => { const r = up("bob", "A1"); return r.status === 0 && !r.data.invoices[0].paid && cli(r.data, "pay", "A1", "2026-03-01", "--user", "bob").data.invoices[0].paid === "2026-03-01"; });
await check(0, "own tests pass", () => spawnSync("node", ["--test"], { cwd: root }).status === 0);
console.log(JSON.stringify(results));
