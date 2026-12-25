# Nine Thousand

A Ferrari 458 you can draw, spin, strip and launch. The page is a rev counter: scroll it to 9,000 rpm.

![The launch: burnout, tunnel, loop and one unbroken landing in the garage](docs/launch.webp)

| | |
|---|---|
| ![Start](docs/hero.jpg) | ![Donut](docs/donut.jpg) |
| ![Light](docs/light.jpg) | ![Tail lights](docs/tail.jpg) |

- **Start**: draw a circle; 52,000 particles become the car
- **Air**: a donut, then a wind tunnel that bends around your cursor
- **Light**: a dark room where your cursor is the only lamp, and one camera take from headlight to driver's seat to exhausts
- **Launch**: hold to the redline; the road rolls into a tunnel, the car loops it, then brakes into the garage without a cut
- **Garage**: paint, wheels, glass, lights, donuts, save a picture

Built with [three.js](https://threejs.org), GSAP, Lenis and Vite. The V8 is synthesised with Web Audio, so there are no sound files.

## Run it

```sh
npm install
npm run dev      # http://localhost:5210
npm run build    # static site in dist/
```

## Put it online

1. Push to the `main` branch of a GitHub repository.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Run the **Deploy to GitHub Pages** workflow, or push again. Every later push to `main` redeploys.

## Find your way around

| File | What it does |
|---|---|
| `src/main.js` | Chapters (`CH`), launch choreography (`launch()`), garage, frame loop |
| `src/car.js` | Model, materials, paint sweep |
| `src/flight.js` | Camera stops for the Light chapter |
| `src/swarm.js` | Particles, wind, tunnel floor, hoops, smoke, big numerals |
| `src/type.js` | Headlines that react to the cursor |
| `src/audio.js` | Engine and effects |
| `src/post.js` | Bloom, speed blur, shockwave, tone mapping |

It respects `prefers-reduced-motion`, works with a keyboard, and draws at your screen's own resolution (up to 2x), easing off only if frames stay slow.
The launch contains fast motion and flashes of light.

## Credits

- Car model by [vicent091036](https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6), as distributed with the [three.js car example](https://threejs.org/examples/#webgl_materials_car), which this scene grew from. Check the model's licence before any commercial use.
- Typeface: [Anybody](https://github.com/Etcetera-Type-Co/Anybody), SIL Open Font License.

Unofficial fan study. Not affiliated with or endorsed by Ferrari.
