import Link from "next/link";
import Image from "next/image";
import growwLogo from "../../public/groww-logo.png";
import { appPath } from "@/lib/paths";
import { ReactNode } from "react";

type Props = {
  children: ReactNode;
  title?: string;
  backHref?: string;
  backLabel?: string;
  wide?: boolean;
};

export function AppShell({
  children,
  title,
  backHref = appPath("/"),
  backLabel = "MeetRoute",
  wide = false,
}: Props) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <Link href={backHref} className="app-logo">
          <span className="app-logo-mark" aria-hidden />
          <span>{backLabel === "MeetRoute" ? "MeetRoute" : backLabel}</span>
        </Link>
        <div className="app-header__context">
          {title && <span className="app-header-title">{title}</span>}
          <span className="app-header__assignment">
            <Image src={growwLogo} alt="" width={28} height={28} />
            <span><strong>Groww</strong><small>Product assignment</small></span>
          </span>
        </div>
      </header>
      <main className={wide ? "app-main app-main--wide" : "app-main"}>{children}</main>
    </div>
  );
}
