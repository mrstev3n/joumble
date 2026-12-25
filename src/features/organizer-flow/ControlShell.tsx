import type { ReactNode } from "react";
import { Back, Brand, Languages, LocalNotice } from "../../ui/components.tsx";
export function ControlShell({ children }: { children: ReactNode }) {
  return (
    <>
      <LocalNotice />
      <header className="control-shell-heading">
        <div>
          <Back />
          <Brand small />
        </div>
        <Languages />
      </header>
      <main className="control-workspace">{children}</main>
    </>
  );
}
