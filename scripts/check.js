// Checks every process family: process.yml matches the schema, every model it
// names exists and parses as BPMN 2.0 with a diagram, and the roles it lists are
// the base model's lanes.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { globSync } from "glob";
import * as yaml from "js-yaml";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { BpmnModdle } from "bpmn-moddle";

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);
const validate = ajv.compile(JSON.parse(readFileSync("schema/process.schema.json", "utf8")));
const moddle = new BpmnModdle();
const problems = [];

async function lanesOf(file) {
  const { rootElement, warnings } = await moddle.fromXML(readFileSync(file, "utf8"));
  if (warnings.length) problems.push(`${file}: ${warnings.map((w) => w.message).join("; ")}`);
  if (!rootElement.diagrams?.length) problems.push(`${file}: no diagram (bpmndi) to draw it from`);
  return rootElement.rootElements
    .filter((e) => e.$type === "bpmn:Process")
    .flatMap((p) => (p.laneSets || []).flatMap((s) => s.lanes || []))
    .map((l) => l.name);
}

const families = globSync("processes/*/*/process.yml").sort();

for (const file of families) {
  const dir = dirname(file);
  const meta = yaml.load(readFileSync(file, "utf8"));

  if (!validate(meta)) {
    problems.push(`${file}: ${ajv.errorsText(validate.errors)}`);
    continue;
  }
  if (meta.id !== dir.replace(/^processes\//, "")) {
    problems.push(`${file}: id should be ${dir.replace(/^processes\//, "")}`);
  }

  const models = [meta.model, ...(meta.variants || []).map((v) => v.model)];
  for (const model of models) {
    const path = join(dir, model);
    if (!existsSync(path)) {
      problems.push(`${file}: ${model} doesn't exist`);
      continue;
    }
    try {
      const lanes = await lanesOf(path);
      if (model === meta.model) {
        const missing = meta.roles.filter((r) => !lanes.includes(r));
        if (missing.length) problems.push(`${file}: roles not lanes in ${model}: ${missing.join(", ")}`);
      }
    } catch (error) {
      problems.push(`${path}: ${error.message}`);
    }
  }
}

const listed = new Set(
  families.flatMap((file) => {
    const meta = yaml.load(readFileSync(file, "utf8"));
    return [meta.model, ...(meta.variants || []).map((v) => v.model)].map((m) => join(dirname(file), m));
  })
);
for (const model of globSync("processes/**/*.bpmn")) {
  if (!listed.has(model)) problems.push(`${model}: not listed in its family's process.yml`);
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`✓ ${families.length} families, ${listed.size} models`);
