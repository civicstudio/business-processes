# Business Processes

Open business process models, in BPMN 2.0, that anyone can read, download, adapt and run.

Browse them at https://bpmn.civic.studio.

Each model is a plain `.bpmn` file.
It opens in any BPMN tool (bpmn.io, Camunda Modeler, Touchpoints and others), and it is yours to use under [CC BY 4.0](LICENSE).

## Layout

One folder per process family, grouped by domain:

```
processes/
  food-service/
    order-to-table/
      process.yml            # what it is, who's in it, its variants
      README.md              # the story: goal, trigger, roles, sources
      order-to-table.bpmn    # the base model
      variants/
        counter-pay-first.bpmn
```

`process.yml` follows [schema/process.schema.json](schema/process.schema.json).

## Variants

A variant has the same goal and outcome as its base, by a different path.
Counter service, table service and delivery all end with a fed, paid guest, so they are variants of one family.
A different outcome (a catering quote, a complaint) is a different process.

Every variant is a complete model that stands on its own, so any one file can be downloaded and used.
`process.yml` names what sets each variant apart (`differs_by`), and the site shows what changed from the base.
Add the variants people actually run, not every combination.

## Licensing

- Process models, their `process.yml` and their READMEs: [Creative Commons Attribution 4.0](LICENSE).
  Credit "Business Processes contributors" with a link to https://bpmn.civic.studio.
- Code (the site generator and its scripts): [MIT](LICENSE-CODE).
- Diagrams on the site are drawn with [bpmn-js](https://bpmn.io), whose license asks that the bpmn.io watermark on each rendered diagram stay visible.
  We keep it, and credit bpmn.io on every page.

BPMN 2.0 is an open standard from the [Object Management Group](https://www.omg.org/spec/BPMN/2.0.2/).

## Building the site

```
npm install
npm test        # lint every model and check each process.yml
npm run build   # write the site to _site/
```

Pushes to `main` publish the site to GitHub Pages.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
