# Nova G-Code Maker

A browser-based DXF to G-Code converter built for CNC drill machines. Converts CorelDRAW DXF files to CNC-ready `.tap` G-Code — no AutoCAD or ArtCAM needed.

Built for **Krushnavi Laser & CNC**.

## Features

- **Drag & drop** DXF files (batch processing supported)
- **Instant conversion** — spline center extraction → drill point G-Code
- **Point preview** canvas showing the drill pattern
- **Configurable CNC parameters** — spindle RPM, feed rate, drill depth, safe Z, tool number
- **Y axis flip toggle** — handles different CorelDRAW export orientations
- **Nearest neighbor path optimization** — reduces machine travel time
- **Boundary detection** — automatically uses the work area rectangle as origin, preserving design positioning
- **Dark/Light theme** with persistence
- **Download individual or all** `.tap` files
- **100% browser-based** — no server, no backend, no install

## How It Works

1. CorelDRAW exports designs as DXF files containing small diamond-shaped **spline entities** (each ~2.5mm) representing drill points
2. The tool parses each spline, computes its **center point**, and converts it to a G-Code drill cycle
3. A boundary spline (the work area rectangle) is detected and used as the coordinate origin
4. The output `.tap` file matches ArtCAM's format exactly

### G-Code Pattern (per drill point)

```gcode
G0X{x}Y{y}           ; Rapid move to XY position
G0X{x}Y{y}Z1.000     ; Approach at safe Z
G1Z-1.830F4800.0      ; Plunge drill at feed rate
G0Z1.000              ; Retract
```

## Usage

### Option 1: Open directly
Just open `index.html` in any modern browser (Chrome recommended).

### Option 2: Serve locally
```bash
# Python
python -m http.server 8080

# Node.js
npx serve .
```
Then visit `http://localhost:8080`

### Option 3: Deploy
Deploy to any static hosting — Netlify, Vercel, GitHub Pages, etc.

```bash
# Netlify
netlify deploy --prod --dir .

# Vercel
vercel --prod
```

## Project Structure

```
nova-gcode-maker/
├── index.html          # Main HTML (entry point)
├── css/
│   └── styles.css      # All styles (dark/light themes)
├── js/
│   ├── app.js          # Main app logic (upload, convert, download)
│   ├── dxf-parser.js   # DXF file parser (spline extraction)
│   └── gcode-gen.js    # G-Code generator + preview renderer
├── netlify.toml        # Netlify deploy config
├── vercel.json         # Vercel deploy config
├── .gitignore
├── LICENSE
└── README.md
```

## CNC Parameters (defaults)

| Parameter     | Default   | Description                |
|---------------|-----------|----------------------------|
| Spindle RPM   | 12000     | Spindle speed              |
| Feed Rate     | 4800 mm/min | Plunge feed rate         |
| Drill Depth   | -1.830 mm | Z depth per hole           |
| Safe Z        | 50 mm     | Retract height             |
| Approach Z    | 1.000 mm  | Rapid approach height      |
| Tool          | T1        | Tool number                |

## Browser Support

- Chrome (recommended)
- Firefox
- Edge
- Safari

## License

MIT License — see [LICENSE](LICENSE)
