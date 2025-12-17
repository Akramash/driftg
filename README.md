# Three.js Drift Racing Demo

A complete, self-contained drift-driving game built with vanilla JavaScript and Three.js.

## 🚀 Quick Start

**Simply double-click `index.html`** to play immediately - no web server, build tools, or npm required!

## 🎮 Controls

| Key | Action |
|-----|--------|
| **W** | Accelerate forward |
| **S** | Reverse / Brake |
| **A** | Turn left (or drift left when combined with Space) |
| **D** | Turn right (or drift right when combined with Space) |
| **SPACE** | Drift control (hold or tap) |

## 🌀 Drift Mechanics

### Starting a Drift
1. Press **A** or **D** to choose direction
2. Hold **SPACE** to enter drift mode
3. Tap **SPACE** for quick drift bursts (clutch kicks)

### Drift Angle Zones

- **0-65°** - **Diagonal Drift Zone**: Car slides smoothly while moving forward
- **65-80°** - **Donut Zone**: Car spins in circles, camera orbits around you
- **80°+** - **Spin-Out Zone**: Car loses control and spins, then auto-recovers

### Recovery
- Release **SPACE** to exit drift
- Car smoothly recovers to face the camera's direction
- Slight overshoot effect for realistic weight transfer
- New "straight" aligns with camera view

## 🎥 Camera Behavior

- **Chase Mode**: Default third-person view following the car
- **Orbit Mode**: Activated during donuts (65-80°), smoothly circles around car
- **Recovery Alignment**: Car always aligns to camera's facing direction after drift

## 💨 Visual Effects

- **Low-poly car** with body, cabin, wheels, and spoiler
- **Grid ground** with lane lines for spatial reference
- **Drift smoke particles** that scale with drift intensity
- **Dynamic UI** showing drift status, angle, and speed
- **Color-coded drift bar** (green → yellow → red)

## 📊 UI Elements

- **Top-left panel**: Current drift status, angle, and speed
- **Bottom drift bar**: Visual representation of drift angle
  - Green (0-45°) → Yellow (45-65°) → Red (65-80°)
  - Expands left/right based on drift direction
- **Controls help**: Quick reference guide

## 🎯 Tips for Mastering Drifts

1. **Build speed** before attempting drifts (minimum ~20 speed)
2. **Tap Space** for quick angle adjustments
3. **Hold Space + A/D** to smoothly increase/decrease drift angle
4. **Enter donut mode** by maintaining 65-80° drift angle
5. **Chain drifts** by releasing and re-engaging Space between turns
6. **Watch the drift bar** to stay in your desired zone

## 🛠️ Technical Details

- **Pure vanilla JavaScript** with ES modules
- **Three.js r160** included locally (no CDN dependency)
- **No external assets** - all geometry generated procedurally
- **Momentum-based physics** for realistic weight and slide feel
- **Frame-independent** movement using deltaTime

## 📁 Files

- `index.html` - Main HTML document
- `game.js` - Complete game logic and physics
- `style.css` - UI styling
- `three.module.js` - Three.js library (1.3MB)

## 🎨 Customization Ideas

- Adjust drift sensitivity in `game.js` (search for `angleIncreaseRate`)
- Change car colors by modifying `bodyMaterial.color`
- Modify camera distance/height in `updateCamera()`
- Tweak physics values like `maxSpeed`, `accelRate`, etc.
- Add more particle effects or visual flair

## 🐛 Troubleshooting

**Game doesn't load:**
- Ensure all files are in the same directory
- Check browser console for errors (F12)
- Try using Chrome/Firefox/Edge

**Performance issues:**
- Reduce particle spawn rate in `spawnDriftSmoke()`
- Lower shadow quality in renderer settings

---

**Enjoy drifting!** 🏎️💨
