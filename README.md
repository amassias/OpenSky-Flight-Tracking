<p align="center"><img src="public/favicon.svg" width="72" alt=""></p>

<h1 align="center">SkyTrace</h1>

<p align="center">A live flight tracker that runs in your browser. Free, open source, no account.</p>

<p align="center">
  <a href="https://opensky-flight-tracking.vercel.app/"><b>Open the map</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://opensky-flight-tracking.vercel.app/skytrace-film.mp4">Watch the video</a>
  &nbsp;&nbsp;&nbsp;
  <a href="#run-it-locally">Run it locally</a>
</p>

<p align="center">
  <a href="https://opensky-flight-tracking.vercel.app/skytrace-film.mp4"><img src="docs/media/skytrace-film.webp" width="760" alt="SkyTrace showing live aircraft worldwide, then a flight, an airport, the weather and the phone layout"></a>
</p>

## What it does

- Click an aircraft to see its route, altitude, speed, photo and past owners, or replay its trace.
- Search for a flight, a registration, an aircraft type, an airline or an airport.
- Open an airport to see its departures, arrivals, weather and runways.
- Add weather to the map: radar, clouds, lightning, turbulence, or winds by flight level.
- Tell aircraft apart by their shape. A Cessna 172 looks like a Cessna 172, and an A380 like an A380.
- Ask Jet, the assistant, for "Paris to New York" or "planes over Japan".
- Get an alert when an aircraft you follow takes off, lands or sends an emergency code while the page is open.

In Alerts, choose Undo to restore the last aircraft you removed before leaving the tab.

With the keyboard, tab to the map toolbar and use the left and right arrows to move between controls. Enter opens a panel and Escape returns to its button.

It works on phones, in English and French.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/skytrace-desktop-selected-flight.png" alt="A selected flight with its route, trace and altitude profile"></td>
    <td width="50%"><img src="docs/screenshots/skytrace-desktop-weather.png" alt="Winds aloft over the North Atlantic"></td>
  </tr>
</table>

Airport Info explains the current METAR group by group. Set SKYLINK_API_KEY on the server to show direct links to approach charts where SkyLink lists individual PDFs. Coverage varies. Check the original publication and effective date. SkyTrace is for reference only.

## Limits and privacy

Positions come from volunteers' receivers, through [OpenSky](https://opensky-network.org/), [adsb.fi](https://adsb.fi/) and [adsb.lol](https://adsb.lol/). Few receivers cover the oceans, so aircraft disappear there. The route shown is usually the one its callsign normally flies, and it can be wrong on a given day. Do not use SkyTrace for navigation.

Jet handles map commands locally. For online answers, it sends your question, up to four recent exchanges and relevant flight, traffic and airport data to Cloudflare. If Cloudflare is unavailable, Groq, SambaNova or the configured Ollama server may receive the same data. Online AI and backup providers are on by default. Jet respects earlier choices saved in this browser.

## Run it locally

With Node.js 22 (22.13 or newer):

```bash
npm install
npm run dev:live
```

Open `http://localhost:5173`. The page runs on your computer and reads its data from the public site.

To run the API too, you need Python 3.12 and a free [OpenSky](https://opensky-network.org/) API client. Copy `.env.example` to `.env`, add your client ID and secret, and remove the `SKYTRACE_API_ORIGIN` line. Then:

```bash
python3 -m pip install -r requirements-dev.txt
python3 -m backend.server   # in one terminal
npm run dev                 # in another
```

Before you send a change, run `npm run verify`.

## Architecture

[![SkyTrace C4 system context](docs/architecture-context.png)][architecture-viewer]

[Explore all five views in draw.io][architecture-viewer]

[Read the architecture notes](ARCHITECTURE.md) or [download the editable diagram](docs/architecture.drawio).

[architecture-viewer]: https://viewer.diagrams.net/?nav=1&layers=1#Uhttps%3A%2F%2Fraw.githubusercontent.com%2Famassias%2FOpenSky-Flight-Tracking%2Fmain%2Fdocs%2Farchitecture.drawio

## Documentation

- [How each feature works, and its limits](docs/BEHAVIOUR.md)
- [Public API](docs/API.md)
- [Issues](https://github.com/amassias/OpenSky-Flight-Tracking/issues)

## License

The code is under the [MIT license](LICENSE). The aircraft drawings are by RexKramer1 and contributors, under the [GPL-3.0](data/aircraft-silhouettes/README.md). Icons are from [Font Awesome Free](https://fontawesome.com), under CC BY 4.0. The title animation of the home page is from [React Bits](https://reactbits.dev), under [MIT with the Commons Clause](src/vendor/react-bits/LICENSE.md).
