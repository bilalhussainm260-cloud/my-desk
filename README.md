# My desk

A personal website for your tasks, quick links, notes and small tools.

## Run it

```
npm start
```

Then open http://localhost:3000. No packages to install; it needs only Node.js.
Use `npm run dev` to restart the server automatically when you edit `server.js`.

## Files

| File | What it does |
| --- | --- |
| `public/index.html` | The page structure (HTML) |
| `public/style.css` | The look and the animations (CSS) |
| `public/script.js` | Everything interactive, and the calls to the backend (JavaScript) |
| `server.js` | The backend: serves the site and stores data through a REST API |
| `data.json` | Your saved tasks, links and notes (created on first run) |

## API

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/desk` | Everything: `{ tasks, links, notes }` |
| GET | `/api/tasks` | One list (`tasks`, `links` or `notes`) |
| POST | `/api/tasks` | Add an item |
| PUT | `/api/tasks` | Replace a whole list |
| PATCH | `/api/tasks/:id` | Change an item |
| DELETE | `/api/tasks/:id` | Delete an item |
| DELETE | `/api/tasks?done=true` | Clear finished tasks |
| POST | `/api/reset` | Restore the sample content |

## Run it with Docker

Start Docker Desktop first, then in this folder:

```
docker compose up -d --build
```

Open http://localhost:3000. Your data is kept in the `desk-data` volume, so it survives restarts and rebuilds.

| Command | Does |
| --- | --- |
| `docker compose logs -f` | Show the server's output |
| `docker compose down` | Stop the container (data is kept) |
| `docker compose down -v` | Stop it and delete the saved data |

Without Compose:

```
docker build -t my-desk .
docker run -d -p 3000:3000 -v desk-data:/app/data --name my-desk my-desk
```
