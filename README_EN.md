# BookHelper · 书海人物志

[简体中文](./README.md) | English

> A lightweight, zero-dependency local web reading companion built for readers who want crystal-clear character relationship graphs, custom hand-drawn scene maps, spoiler-free memory cards, and personal reading notes.

---

## UI Preview

### 1. Bookshelf Index (Drag-and-Drop Reordering / Last Visited / Recently Added)
![Bookshelf Index](docs/screenshots/shelf.png)

### 2. Zoned Character Relationship Graph & Profile Cards (Spoiler-Free, Editable & Notes)
![Character Graph](docs/screenshots/graph.png)

### 3. Custom Hand-Drawn Scene & Map Overview (Hover Labels for Instant Recall)
![Scene Map](docs/screenshots/map.png)

---

## Features

- **Flexible Bookshelf & Sorting**: Supports unlimited books, custom drag-and-drop ordering, and quick sorting by last visited or recently added.
- **Zoned Character Relationship Graphs**: Groups characters cleanly by family or faction with zoom/pan, faction filtering, search, and hover memory cards.
- **Custom Hand-Drawn Scene Maps**: Retro vector overview maps for spatial stories with interactive character and location labels.
- **In-Place Editing & Personal Notes**: Click any character or location to edit names, annotations, and personal reading notes (persisted to local JSON).
- **Spoiler-Free Design**: Spoiler-free mode is enabled by default; late-story twists and endings stay collapsed until expanded.
- **Zero-API External AI Book Builder**: Generate structured prompts with SVG map examples for any external AI (ChatGPT / DeepSeek / Claude / Kimi) and import the resulting JSON in one click.
- **Light Paper & Dark Themes**: Toggle between warm paper-study mode and eye-friendly dark mode in the top-right corner.
- **Built-in Agent Skill**: Includes `.agents/skills/book-helper-add-book/SKILL.md` for automated book structuring in Skill-enabled AI assistants.

---

## Quick Start

### Requirements
- [Node.js](https://nodejs.org/) (v18+, zero third-party npm dependencies required)

### Launch
- **Windows**: Double-click `start.bat` to start the local server and open `http://localhost:3456`.
- **CLI**:
  ```bash
  node server.js
  ```
  Then open `http://localhost:3456` in your browser.

---

## Author & License

- **Author**: [czr27](https://github.com/czr27)
- **Email**: [czr27@qq.com](mailto:czr27@qq.com)
- **GitHub**: https://github.com/czr27
- **License**: [CC BY-NC-SA 4.0](./LICENSE) (Attribution-NonCommercial-ShareAlike 4.0 International — **Strictly for personal study and non-commercial use only**)

## Support & Sponsor

If you find this project helpful, please consider giving it a **⭐ Star** in the top-right corner! Your support keeps this project alive and growing. You can also buy the author a coffee via WeChat Sponsor ☕:

<p align="center">
  <img src="https://raw.githubusercontent.com/czr27/.github/main/assets/wechat-sponsor.jpg" width="200" alt="WeChat Sponsor QR Code" />
</p>
