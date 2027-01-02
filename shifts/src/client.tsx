import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/page";

class AppBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="restore-account" role="alert">
      <strong>Small Talk</strong>
      <p>Не удалось показать экран. Откройте приложение ещё раз.</p>
      <button type="button" className="secondary" onClick={() => location.reload()}>Повторить</button>
    </main>;
  }
}

createRoot(document.getElementById("root")!).render(<AppBoundary><App /></AppBoundary>);
