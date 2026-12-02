# ⚡ UtilityHub by Mightycgm

A collection of **56 local-first, privacy-first browser tools** built with **Next.js 16 + React 19 + TypeScript + Tailwind v4**, designed with an **Industrial Workbench ("Dense / Flush / Hairline")** UI and deployed statically on GitHub Pages.

**Live:** [https://mightycgm.github.io/Mightycgm-Utility](https://mightycgm.github.io/Mightycgm-Utility)

---

## Highlights

- **Smart Omnibox & `Ctrl+K` Command Palette:** Search all 56 tools, drop any file to route directly to compatible tools with auto-loaded input, or paste `#HEX` colours, JSON, Base64, Unix timestamps, and math expressions for instant inline results.
- **Industrial Workbench UI:** Crisp `0px` corners, `2px` outer tool frames, `1px` segmented controls, `lucide-react` SVG icons, and no-flash **Dark (Obsidian + Crimson) / Light (Warm Paper)** theme toggle.
- **Zero-Server Sharing:** Instant `#z=` deflate-compressed link sharing for **Text Share**, **Log Share**, and **URL Shortener** without requiring any API key (plus optional JSONBin cloud mode).
- **100% Client-Side Privacy:** Image processing, ONNX WASM AI background removal, audio/video editing, and PDF manipulation run completely inside your browser.

---

## 56 Tools Across 8 Workbenches

| Category | Tools |
| :--- | :--- |
| **Colour (9)** | Colour Atlas, Colour Converter, Contrast Checker, Gradient Generator, Harmony Generator, Palette Collection, Palette Extractor, Palette Generator, Tailwind Shade Generator |
| **Images & Assets (10)** | Background Remover, Favicon Generator, Image Converter, Image De-skewer, Metadata Stripper, Paste Image, Placeholder Generator, SVG Optimiser, Base64 Image Encoder, Watermarker |
| **Audio & Video (5)** | Audio Extractor, Audio Normaliser, Video Muter, Video to GIF, Video Trimmer |
| **Typography & Text (8)** | Document Converter, Text Editor, Glyph Browser, PX to REM, Text Diff, Typography Calculator, Word Counter (TH/EN), Text Share |
| **PDF (6)** | PDF to Markdown, PDF Organiser, Images to PDF, PDF Rotate & Crop, PDF Page Numbers, PDF Compressor |
| **Dev Tools (7)** | Cron Builder, HTTP Status, JSON Formatter, Meta Tag Generator, Tailwind Cheat Sheet, UUID Generator, Log Share |
| **Other Tools (6)** | QR Generator (URL/Wi-Fi/vCard/Batch + Scanner), Barcode Generator, Password Generator, Cipher Decoder, Text Scratchpad, URL Shortener |
| **Calculators (5)** | Algebra Calculator, Base Converter, Encoding Tools, Time Calculator, Unit Converter |

---

## Local Development

```bash
npm install --legacy-peer-deps
npm run dev
```

## Static Build

```bash
npm run build
```
