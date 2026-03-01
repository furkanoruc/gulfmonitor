import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  panelId: string;
}

export function Panel({ title, subtitle, rightSlot, children, panelId }: PanelProps) {
  return (
    <section className="panel" data-panel-id={panelId} tabIndex={-1}>
      <header className="panel-header">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {rightSlot ? <div className="panel-actions">{rightSlot}</div> : null}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}
