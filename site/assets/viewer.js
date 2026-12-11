// Draws the page's model with the bpmn-js navigated viewer. The bpmn.io
// watermark it draws stays, as its license asks.
(async () => {
  const canvas = document.getElementById("canvas");
  if (!canvas || !window.BpmnJS) return;
  const viewer = new window.BpmnJS({ container: canvas });
  try {
    const xml = await (await fetch(canvas.dataset.bpmn)).text();
    await viewer.importXML(xml);
    viewer.get("canvas").zoom("fit-viewport", "auto");
  } catch (error) {
    canvas.textContent = "The diagram couldn't be drawn here. Download the model to open it in any BPMN tool.";
  }
})();
