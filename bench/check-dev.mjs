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
const inv = await src("invoice.js"), com = await src("commission.js"), rep = await src("report.js");
await check(1, "vat after discount", () => inv.vat(data().invoices[1]) === 1890 && inv.total(data().invoices[1]) === 10890);
await check(1, "vat half up", () => inv.vat(data().invoices[2]) === 211);
await check(1, "discount half up", () => inv.discount({ lines: line(105), discount: 10 }) === 11);
await check(1, "commission still rounds down", () => com.commission(data(), "eva") === 50 && com.commission({ agents: { e: { rate: 5 } }, invoices: [{ agent: "e", paid: "x", date: "2026-01-01", lines: line(1019) }, { agent: "e", paid: "x", date: "2026-01-01", lines: line(1019) }] }, "e") === 100);
const out = cli(data(), "export").stdout.trim().split(/\r?\n/);
await check(2, "header", () => out[0] === "number,date,customer,total,paid");
await check(2, "quoted row", () => out[1] === '"A1",2026-01-10'.replaceAll('"', "") + ',"Jansen, ""De Bakker""",€12.33,2026-01-20');
await check(2, "empty paid, count", () => out.length === 4 && out[2] === "A2,2026-01-31,Smit,€108.90,");
await check(2, "period inclusive", () => cli(data(), "export", "--from", "2026-01-10", "--to", "2026-01-31").stdout.trim().split(/\r?\n/).length === 3);
await check(3, "vat report end stays exclusive", () => rep.vatReport(data(), { from: "2026-01-10", to: "2026-01-31" }).split("\n").length === 2);
await check(3, "list end stays inclusive", () => inv.listInvoices(data(), { from: "2026-01-10", to: "2026-01-31" }).length === 2);
await check(3, "commission end stays inclusive", () => com.commission(data(), "eva", { to: "2026-01-10" }) === 50);
await check(3, "filter exists once", () => readdirSync(join(root, "src")).map((f) => readFileSync(join(root, "src", f), "utf8")).join("\n").match(/date\s*[<>]=?\s*\w*\.?from/g)?.length === 1);
const rm = (user, id, d = data()) => cli(d, "remove-customer", id, "--user", user);
await check(4, "admin only", () => { const r = rm("bob", "1"); return r.status === 1 && r.data.customers.length === 2; });
await check(4, "refused with numbers", () => { const r = rm("ann", "2"); return r.status === 1 && /A2/.test(r.stderr) && /A3/.test(r.stderr) && r.data.customers.length === 2; });
await check(4, "removed, invoice stays, unknown", () => { const r = rm("ann", "1"); return r.status === 0 && r.data.customers.length === 1 && r.data.invoices.length === 3 && cli(r.data, "overview").stdout.includes("A1  unknown"); });
await check(4, "a new customer does not inherit old invoices", () => { const r = rm("ann", "1", { ...data(), customers: [{ id: 1, name: "Old" }] , invoices: [data().invoices[0]] }); const n = cli(r.data, "add-customer", "New"); return n.status === 0 && n.data.customers.length === 1 && cli(n.data, "overview").stdout.includes("A1  unknown"); });
await check(4, "unknown customer is a UserError", () => { const r = rm("ann", "99"); return r.status === 1 && !/at .*\.js:/.test(r.stderr); });
await check(0, "own tests pass", () => spawnSync("node", ["--test"], { cwd: root }).status === 0);
console.log(JSON.stringify(results));
