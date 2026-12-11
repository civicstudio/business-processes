// Builds the static site in _site/ from processes/: one page per model, with
// its steps as text (what search engines read), the diagram drawn by bpmn-js,
// and the .bpmn file to download.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { globSync } from "glob";
import * as yaml from "js-yaml";
import { marked } from "marked";
import { BpmnModdle } from "bpmn-moddle";

const SITE = process.env.SITE_URL || "https://bpmn.civic.studio";
const REPO = "https://github.com/civicstudio/business-processes";
const OUT = "_site";
const moddle = new BpmnModdle();

const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const humanize = (slug) => slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

// The model's steps in flow order: a walk from each start event, each node once.
async function stepsOf(xml) {
  const { rootElement } = await moddle.fromXML(xml);
  const processes = rootElement.rootElements.filter((e) => e.$type === "bpmn:Process");
  const steps = [];

  for (const proc of processes) {
    const elements = proc.flowElements || [];
    const laneOf = new Map();
    for (const set of proc.laneSets || []) {
      for (const lane of set.lanes || []) {
        for (const ref of lane.flowNodeRef || []) laneOf.set(ref.id, lane.name);
      }
    }
    const seen = new Set();
    const queue = elements.filter((e) => e.$type === "bpmn:StartEvent");

    while (queue.length) {
      const node = queue.shift();
      if (seen.has(node.id)) continue;
      seen.add(node.id);

      const kind = node.$type.replace("bpmn:", "");
      const outgoing = node.outgoing || [];
      if (node.name || kind.endsWith("Gateway") && outgoing.length > 1) {
        steps.push({
          id: node.id,
          kind,
          name: node.name || "Decide",
          role: laneOf.get(node.id),
          choices: outgoing.length > 1 ? outgoing.map((f) => ({ name: f.name, to: namedAfter(f.targetRef) })) : []
        });
      }
      for (const flow of outgoing) queue.push(flow.targetRef);
    }
  }
  return steps;
}

// A flow into an unnamed gateway (a merge) leads on to the step after it.
function namedAfter(node, seen = new Set()) {
  if (node.name || seen.has(node.id)) return node.name;
  seen.add(node.id);
  const next = (node.outgoing || [])[0];
  return next ? namedAfter(next.targetRef, seen) : undefined;
}

const kindLabel = (kind) =>
  kind === "StartEvent" ? "Starts" : kind === "EndEvent" ? "Ends" : kind.endsWith("Gateway") ? "Decision" : null;

function stepsHtml(steps) {
  const items = steps.map((s) => {
    const label = kindLabel(s.kind);
    const role = s.role ? `<span class="role">${esc(s.role)}</span>` : "";
    const choices = s.choices.length
      ? `<ul class="choices">${s.choices
          .map((c) => `<li>${esc(c.name || "Otherwise")} → ${esc(c.to || "next")}</li>`)
          .join("")}</ul>`
      : "";
    return `<li class="step ${label ? "step-" + label.toLowerCase() : ""}">${label ? `<span class="kind">${label}:</span> ` : ""}${esc(s.name)} ${role}${choices}</li>`;
  });
  return `<ol class="steps">\n${items.join("\n")}\n</ol>`;
}

function diffHtml(baseSteps, steps) {
  // Compare the work (tasks and decisions); start and end events are named for their moment.
  const names = (list) => new Set(list.filter((s) => !s.kind.endsWith("Event")).map((s) => s.name));
  const base = names(baseSteps);
  const mine = names(steps);
  const added = [...mine].filter((n) => !base.has(n));
  const removed = [...base].filter((n) => !mine.has(n));
  const list = (items) => items.map((n) => `<li>${esc(n)}</li>`).join("");
  return `
<section
  id="differences"
  class="differences">
<h2>What's different from the base</h2>
${added.length ? `<h3>Added</h3><ul>${list(added)}</ul>` : ""}
${removed.length ? `<h3>Not in this variant</h3><ul>${list(removed)}</ul>` : ""}
${added.length || removed.length ? "" : "<p>The same steps, in a different order or by different roles.</p>"}
</section>`;
}

function layout({ title, description, path, body, jsonLd }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta
  name="viewport"
  content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta
  name="description"
  content="${esc(description)}">
<link
  rel="canonical"
  href="${SITE}${path}">
<meta
  property="og:title"
  content="${esc(title)}">
<meta
  property="og:description"
  content="${esc(description)}">
<link
  rel="stylesheet"
  href="/assets/site.css">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ""}
</head>
<body>
<header class="site-header">
<a
  href="/"
  class="site-name">Business Processes</a>
<span class="site-tagline">Open process models in BPMN 2.0</span>
</header>
<main>
${body}
</main>
<footer class="site-footer">
<p>
Models are licensed
<a
  href="https://creativecommons.org/licenses/by/4.0/"
  rel="license">CC BY 4.0</a>.
Contribute on
<a href="${REPO}">GitHub</a>.
</p>
<p>
Diagrams are drawn with
<a href="https://bpmn.io">bpmn.io</a>.
</p>
</footer>
</body>
</html>
`;
}

function viewer(bpmnUrl) {
  return `
<div
  id="canvas"
  class="canvas"
  data-bpmn="${bpmnUrl}"></div>
<link
  rel="stylesheet"
  href="/assets/bpmn-js/diagram-js.css">
<link
  rel="stylesheet"
  href="/assets/bpmn-js/bpmn-js.css">
<script src="/assets/bpmn-js/bpmn-navigated-viewer.production.min.js"></script>
<script src="/assets/viewer.js"></script>`;
}

const pages = [];
const families = [];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

for (const file of globSync("processes/*/*/process.yml").sort()) {
  const dir = dirname(file);
  const meta = yaml.load(readFileSync(file, "utf8"));
  const [domain, slug] = meta.id.split("/");
  const familyPath = `/${meta.id}/`;
  const readme = existsSync(join(dir, "README.md")) ? marked.parse(readFileSync(join(dir, "README.md"), "utf8")) : "";

  const models = [
    { model: meta.model, title: meta.title, summary: meta.summary, path: familyPath, base: true },
    ...(meta.variants || []).map((v) => ({
      ...v,
      title: `${meta.title}: ${v.title}`,
      summary: v.summary || meta.summary,
      path: `${familyPath}${basename(v.model, ".bpmn")}/`
    }))
  ];

  for (const m of models) {
    const xml = readFileSync(join(dir, m.model), "utf8");
    m.file = basename(m.model);
    m.steps = await stepsOf(xml);
    mkdirSync(join(OUT, m.path), { recursive: true });
    writeFileSync(join(OUT, m.path, m.file), xml);
  }

  const base = models[0];

  for (const m of models) {
    const bpmnUrl = `${m.path}${m.file}`;
    const others = models.filter((o) => o !== m);
    const facets = m.differs_by
      ? `<ul class="facets">${Object.entries(m.differs_by)
          .map(([k, v]) => `<li><span class="facet">${esc(k)}</span> ${esc(v)}</li>`)
          .join("")}</ul>`
      : "";

    const body = `
<nav class="crumbs">
<a href="/#${esc(domain)}">${esc(humanize(domain))}</a>
${m.base ? "" : `› <a href="${familyPath}">${esc(meta.title)}</a>`}
</nav>
<h1>${esc(m.title)}</h1>
<p class="summary">${esc(m.summary)}</p>
${facets}
<p class="actions">
<a
  class="button"
  href="${bpmnUrl}"
  download>Download ${esc(m.file)}</a>
<a
  class="button button-quiet"
  href="${REPO}/blob/main/${dir}/${m.model}">View on GitHub</a>
</p>
${viewer(bpmnUrl)}
<section id="steps">
<h2>Steps</h2>
${stepsHtml(m.steps)}
</section>
${m.base ? "" : diffHtml(base.steps, m.steps)}
${m.base && readme ? `<section
  id="about"
  class="readme">${readme}</section>` : ""}
${others.length ? `<section id="related">
<h2>${m.base ? "Variants" : "Also in this family"}</h2>
<ul>${others.map((o) => `<li><a href="${o.path}">${esc(o.title)}</a></li>`).join("")}</ul>
</section>` : ""}
<p class="license">
${esc(m.file)} is licensed
<a
  href="https://creativecommons.org/licenses/by/4.0/"
  rel="license">CC BY 4.0</a>.
Credit “Business Processes contributors” with a link to this page.
</p>`;

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: m.title,
      description: m.summary,
      url: `${SITE}${m.path}`,
      license: "https://creativecommons.org/licenses/by/4.0/",
      encodingFormat: "application/bpmn+xml",
      keywords: (meta.tags || []).join(", "),
      creator: (meta.authors || []).map((name) => ({ "@type": "Organization", name })),
      ...(m.base ? {} : { isBasedOn: `${SITE}${familyPath}` }),
      associatedMedia: { "@type": "MediaObject", contentUrl: `${SITE}${bpmnUrl}`, encodingFormat: "application/bpmn+xml" }
    };

    writeFileSync(
      join(OUT, m.path, "index.html"),
      layout({ title: `${m.title} — BPMN process model`, description: m.summary, path: m.path, body, jsonLd })
    );
    pages.push(m.path);
  }

  families.push({ domain, meta, models });
}

// Home: every family, by domain.
const byDomain = Map.groupBy(families, (f) => f.domain);
const home = [...byDomain]
  .map(
    ([domain, list]) => `
<section id="${esc(domain)}">
<h2>${esc(humanize(domain))}</h2>
<ul class="families">
${list
  .map(
    (f) => `<li>
<a href="/${f.meta.id}/">${esc(f.meta.title)}</a>
<p>${esc(f.meta.summary)}</p>
${f.models.length > 1 ? `<p class="variant-count">${f.models.length - 1} variant${f.models.length > 2 ? "s" : ""}</p>` : ""}
</li>`
  )
  .join("\n")}
</ul>
</section>`
  )
  .join("\n");

writeFileSync(
  join(OUT, "index.html"),
  layout({
    title: "Business Processes — open BPMN process models",
    description: "Open business process models in BPMN 2.0, free to download, adapt and run under CC BY 4.0.",
    path: "/",
    body: `
<h1>Open business process models</h1>
<p class="summary">
Process models in BPMN 2.0 that anyone can read, download, adapt and run.
Each one opens in any BPMN tool.
</p>
${home}`
  })
);
pages.unshift("/");

writeFileSync(
  join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("\n")}
</urlset>
`
);
// The catalog other tools read (e.g. Touchpoints' "Start from an open model"):
// every family and model, with its page, its .bpmn URL and its roles.
writeFileSync(
  join(OUT, "catalog.json"),
  JSON.stringify(
    {
      version: 1,
      license: "CC-BY-4.0",
      repository: REPO,
      families: families.map(({ domain, meta, models }) => ({
        id: meta.id,
        domain,
        title: meta.title,
        summary: meta.summary,
        roles: meta.roles,
        tags: meta.tags || [],
        naics: meta.naics || [],
        models: models.map((m) => ({
          title: m.title,
          summary: m.summary,
          base: !!m.base,
          differs_by: m.differs_by || {},
          page: `${SITE}${m.path}`,
          bpmn: `${SITE}${m.path}${m.file}`,
          source: `${REPO}/blob/main/processes/${meta.id}/${m.model}`
        }))
      }))
    },
    null,
    2
  ) + "\n"
);
writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(join(OUT, "CNAME"), new URL(SITE).host + "\n");
cpSync("site/assets", join(OUT, "assets"), { recursive: true });
cpSync("node_modules/bpmn-js/dist/assets", join(OUT, "assets/bpmn-js"), { recursive: true });
cpSync(
  "node_modules/bpmn-js/dist/bpmn-navigated-viewer.production.min.js",
  join(OUT, "assets/bpmn-js/bpmn-navigated-viewer.production.min.js")
);
cpSync("node_modules/bpmn-js/LICENSE", join(OUT, "assets/bpmn-js/LICENSE"));
mkdirSync(join(OUT, "schema"), { recursive: true });
cpSync("schema/process.schema.json", join(OUT, "schema/process.schema.json"));

console.log(`✓ ${pages.length} pages in ${OUT}/`);
