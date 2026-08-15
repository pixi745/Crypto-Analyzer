import { ScannerApp } from "./ui/app.ts";
import "./ui/styles.css";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app mount point");
new ScannerApp(root);
