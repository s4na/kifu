async function draw() {
  const target = document.querySelector("main");
  try {
    window.mermaid.initialize({
      startOnLoad: false,
      theme: "neutral",
      securityLevel: "strict",
      suppressErrorRendering: true,
    });
    const { svg } = await window.mermaid.render(
      "diagram",
      document.querySelector("pre").textContent,
    );
    target.innerHTML = svg;
  } catch {
    target.textContent = "図を表示できません。Mermaid の記法を確認してください。";
  }
}
draw();
