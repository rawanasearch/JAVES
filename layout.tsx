import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_Sinhala } from "next/font/google";
import "./globals.css";
import Lock from "./lock";
import Hud from "./hud";
import Install from "./install";
import Face from "./face";
import Workspace from "./workspace";
import Explore from "./explore";
import Studio from "./studio";
import ExifTool from "./exif-tool";
import Agents from "./agents";
import Trading from "./trading";
import SysInfo from "./sysinfo";
import Security from "./security";
import Research from "./research";
import Reminders from "./reminders";
import Jules from "./jules";
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--f-mono" });
const si = Noto_Sans_Sinhala({ subsets: ["sinhala"], weight: ["400", "600"], variable: "--f-si" });
export const metadata: Metadata = { title: "Tony", manifest: "/manifest.json", icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" } };
export const viewport: Viewport = { themeColor: "#030712", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={`${inter.variable} ${mono.variable} ${si.variable}`}><Lock /><Hud /><Install /><Face /><Workspace /><Explore /><Studio /><ExifTool /><Agents /><Trading /><SysInfo /><Security /><Research /><Reminders /><Jules />{children}</body></html>;
}
