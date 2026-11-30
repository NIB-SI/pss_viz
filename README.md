## PSS model exporation

This is a flask application which implements visual exploration of the PSS network. It implements interactive node search (several data fields are indexed), simple editing of selected nodes, and nice interactive visualization of the resulting network (tooltips, colours, etc.). The backend implements neighbourhood and all shortest paths search. If the query contains only one node a neighbourhood is returned. Otherwise, shortest paths between all pairs of nodes are merged and returned ("Force a neighbourhood search": the neighbourhood of all of them; "Directed search": along the edges' direction).

### Where the data comes from

The Explorer holds no data. Every search goes to the SKM web app's PSS graph API (`/api/pss/graph/...`, pss-export's graph queries on the live database; see the web app's `bp_skmapi/README.md`) at `SKM_WEB_URL` (default `http://web:5000`, the web app in the SKM compose network). The Explorer forwards the browser's cookie, so a logged-in member sees all reactions and a visitor the public ones, as on the rest of SKM; it has no sessions of its own.

- `app.py`: the page, and `/biomine/search`, `/biomine/expand`, `/biomine/autocomplete` (calls to the API, at most 2 s to connect and 15 s to answer);
- `utils.py`: the API's nodes and edges as vis.js nodes and edges, with the Explorer's styles;
- `static/main.js`: the page; it escapes every value it puts into HTML.

### Tests

```sh
$ cd services/web
$ pip install -r requirements.txt pytest
$ pytest
```

The tests use a fake API (`tests/test_app.py`).

### Requirements

-  docker
-  docker-compose

Python packages: `services/web/requirements.in` lists the direct dependencies; `requirements.txt` pins every package and is generated from it with `uv pip compile requirements.in -o requirements.txt --python-version 3.12 --python-platform x86_64-manylinux_2_28` (add `--upgrade` to update them).


### How to run

On skm.nib.si and in SKM's development stack, the Explorer runs as the `pss_viz` service of the SKM web app's compose files (it needs the web app). The following command

```sh
$ docker-compose up --build
```

will build the images and run the container alone, at [http://localhost:5005](http://localhost:5005); set `SKM_WEB_URL` (`.env.dev`) to a running SKM web app.

### Deployment

The `docker-compose.prod.yml` configuration file is ready to be used in production. By default, the application is served on port 8080 but this can be changed if needed.

###  Authors

[Vid Podpečan](vid.podpecan@ijs.si)


### License

MIT
