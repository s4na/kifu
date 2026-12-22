import "../design/tokens.css";
import "../design/base.css";

void import("./App")
  .then((app) => app.mount())
  .catch(() => {
    document.getElementById("app")!.replaceChildren();
    document.getElementById("load-error")!.hidden = false;
  });
