# Contributing

New processes, variants and fixes are welcome.

## Adding a process

1. Pick its domain folder under `processes/` (or add one), and make a folder for the family named for its outcome, e.g. `order-to-table`.
2. Add the `.bpmn` file, with its diagram (the `bpmndi` layout), so it renders.
   Name lanes after roles ("Guest", "Kitchen"), not people.
3. Add `process.yml` (see [schema/process.schema.json](schema/process.schema.json)) and a short `README.md`: who it serves, what starts it, how it ends, and where it comes from.
4. Run `npm test` to lint the models and check the metadata.

## Adding a variant

Put the complete model in the family's `variants/` folder, and list it under `variants` in `process.yml` with what sets it apart (`differs_by`).

## Keep models portable

Use plain BPMN 2.0.
Vendor extensions are fine when they're namespaced, but a model should still make sense without them.
Leave out anything private: names of real people, internal systems, credentials.

## Sign-off

By contributing, you agree your models and text are licensed under [CC BY 4.0](LICENSE) and your code under [MIT](LICENSE-CODE).
Sign off each commit (`git commit -s`) to say you have the right to contribute it ([Developer Certificate of Origin](https://developercertificate.org/)).
