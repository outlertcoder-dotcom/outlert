/**
 * Generates the initial migration SQL from the Prisma DMMF, following the exact
 * naming conventions Prisma Migrate uses (Model_pkey, Model_field_key,
 * Model_a_b_idx, Model_field_fkey).
 *
 * Why this exists: it was used to author 0001_init in an environment where the
 * native schema engine could not be downloaded. On any normal machine, prefer
 * `pnpm prisma migrate dev`. CI runs `pnpm db:check-drift` to prove this SQL
 * matches the schema exactly.
 *
 * Usage: node scripts/generate-init-sql.mjs > prisma/migrations/<dir>/migration.sql
 */
import pkg from "@prisma/internals";
import { readFileSync } from "node:fs";

const { getDMMF } = pkg;
const schemaText = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
const { datamodel: dm } = await getDMMF({ datamodel: schemaText });

// DMMF omits `Unsupported("...")` fields, so read them from the schema text.
const unsupported = new Map(); // model -> [{ name, type, optional }]
for (const block of schemaText.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
  const fields = [...block[2].matchAll(/^\s+(\w+)\s+Unsupported\("([^"]+)"\)(\?)?/gm)].map((m) => ({
    name: m[1],
    type: m[2],
    optional: m[3] === "?",
  }));
  if (fields.length) unsupported.set(block[1], fields);
}

const q = (s) => `"${s}"`;
const enumNames = new Set(dm.enums.map((e) => e.name));

function columnType(f) {
  if (f.nativeType) {
    const [t, args] = f.nativeType;
    const a = args?.length ? `(${args.join(",")})` : "";
    switch (t) {
      case "Timestamptz":
        return `TIMESTAMPTZ${a}`;
      case "Timestamp":
        return `TIMESTAMP${a}`;
      case "Date":
        return "DATE";
      case "VarChar":
        return `VARCHAR${a}`;
      case "Char":
        return `CHAR${a}`;
      case "Decimal":
        return `DECIMAL${a}`;
      default:
        throw new Error(`Unhandled native type ${t}`);
    }
  }
  if (enumNames.has(f.type)) return q(f.type);
  const base = {
    String: "TEXT",
    Int: "INTEGER",
    BigInt: "BIGINT",
    Float: "DOUBLE PRECISION",
    Boolean: "BOOLEAN",
    DateTime: "TIMESTAMP(3)",
    Json: "JSONB",
    Decimal: "DECIMAL(65,30)",
  }[f.type];
  if (!base) throw new Error(`Unhandled type ${f.type}`);
  return base;
}

function defaultSql(f) {
  if (!f.hasDefaultValue) return null;
  const d = f.default;
  if (d && typeof d === "object" && !Array.isArray(d)) {
    if (d.name === "now") return "CURRENT_TIMESTAMP";
    if (d.name === "autoincrement" || d.name === "cuid" || d.name === "uuid") return null;
    throw new Error(`Unhandled default fn ${d.name}`);
  }
  if (typeof d === "boolean" || typeof d === "number") return String(d);
  if (typeof d === "string") return `'${d.replace(/'/g, "''")}'`;
  throw new Error(`Unhandled default ${JSON.stringify(d)} on ${f.name}`);
}

const out = [];
// Extensions required by operator classes used in @@index (gin_trgm_ops).
out.push(`-- CreateExtension\nCREATE EXTENSION IF NOT EXISTS "pg_trgm";\n`);
for (const e of dm.enums) {
  out.push(
    `-- CreateEnum\nCREATE TYPE ${q(e.dbName ?? e.name)} AS ENUM (${e.values.map((v) => `'${v.dbName ?? v.name}'`).join(", ")});\n`,
  );
}

const tableName = (m) => m.dbName ?? m.name;
const colName = (m, fieldName) => {
  const f = m.fields.find((x) => x.name === fieldName);
  return f?.dbName ?? fieldName;
};

for (const m of dm.models) {
  const cols = [];
  for (const f of m.fields.filter((x) => x.kind === "scalar" || x.kind === "enum")) {
    const isAutoBig = f.default?.name === "autoincrement";
    let type = columnType(f);
    if (isAutoBig) type = f.type === "BigInt" ? "BIGSERIAL" : "SERIAL";
    let line = `    ${q(f.dbName ?? f.name)} ${type}${f.isList ? "[]" : ""}`;
    if (f.isRequired && !f.isList) line += " NOT NULL";
    const def = defaultSql(f);
    if (def !== null) line += ` DEFAULT ${def}`;
    cols.push(line);
  }
  for (const u of unsupported.get(m.name) ?? []) {
    cols.push(`    ${q(u.name)} ${u.type.toUpperCase()}${u.optional ? "" : " NOT NULL"}`);
  }
  const idFields = m.primaryKey?.fields ?? m.fields.filter((f) => f.isId).map((f) => f.name);
  const pkName = m.primaryKey?.name ?? `${tableName(m)}_pkey`;
  cols.push("");
  cols.push(`    CONSTRAINT ${q(pkName)} PRIMARY KEY (${idFields.map((n) => q(colName(m, n))).join(",")})`);
  out.push(`-- CreateTable\nCREATE TABLE ${q(tableName(m))} (\n${cols.join(",\n").replace(",\n,\n", ",\n\n")}\n);\n`);
}

for (const idx of dm.indexes) {
  if (idx.type === "id") continue;
  const m = dm.models.find((x) => x.name === idx.model);
  const names = idx.fields.map((f) => colName(m, f.name));
  const suffix = idx.type === "unique" ? "key" : "idx";
  const name = idx.dbName ?? `${tableName(m)}_${names.join("_")}_${suffix}`;
  if (name.length > 63) throw new Error(`Index name too long: ${name}`);
  const cols = idx.fields
    .map(
      (f) =>
        q(colName(m, f.name)) +
        (f.operatorClass ? ` ${f.operatorClass}` : "") +
        (f.sortOrder === "desc" ? " DESC" : ""),
    )
    .join(", ");
  const using = idx.algorithm ? ` USING ${idx.algorithm.toUpperCase()} ` : "";
  out.push(
    `-- CreateIndex\nCREATE ${idx.type === "unique" ? "UNIQUE " : ""}INDEX ${q(name)} ON ${q(tableName(m))}${using}(${cols});\n`,
  );
}

const action = (a, required) => {
  const v = a ?? (required ? "Restrict" : "SetNull");
  return {
    Cascade: "CASCADE",
    Restrict: "RESTRICT",
    SetNull: "SET NULL",
    NoAction: "NO ACTION",
    SetDefault: "SET DEFAULT",
  }[v];
};
for (const m of dm.models) {
  for (const f of m.fields.filter((x) => x.kind === "object" && x.relationFromFields?.length)) {
    const target = dm.models.find((x) => x.name === f.type);
    const from = f.relationFromFields.map((n) => colName(m, n));
    const to = f.relationToFields.map((n) => colName(target, n));
    const name = `${tableName(m)}_${from.join("_")}_fkey`;
    const fromRequired = f.relationFromFields.every((n) => m.fields.find((x) => x.name === n).isRequired);
    out.push(
      `-- AddForeignKey\nALTER TABLE ${q(tableName(m))} ADD CONSTRAINT ${q(name)} FOREIGN KEY (${from.map(q).join(", ")}) REFERENCES ${q(tableName(target))}(${to.map(q).join(", ")}) ON DELETE ${action(f.relationOnDelete, fromRequired)} ON UPDATE ${action(f.relationOnUpdate ?? "Cascade")};\n`,
    );
  }
}

process.stdout.write(out.join("\n"));
