'''
The PSS Explorer: a page for searching and drawing the PSS reaction graph. The graph comes live from the
main SKM web app's API (/api/pss/graph, pss-export's graph queries on the database); this app forwards the
browser's cookie, so members see all reactions and visitors the public ones, as everywhere on SKM, and
turns the answers into vis.js networks (utils.graph2json).
'''
import os

import requests
from flask import Blueprint, Flask, jsonify, render_template, request

try:
    from . import utils
except ImportError:
    import utils

# the main web app (inside the compose network)
SKM_WEB_URL = os.environ.get('SKM_WEB_URL', 'http://web:5000').rstrip('/')
API_TIMEOUT = (2, 15)     # seconds: connect, read (the API itself stops a query after 10 s)

bp = Blueprint('bp', __name__, url_prefix='/biomine', static_folder='static/')


class APIError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.message, self.status = message, status


def api(path, params):
    ''' GET /api/pss/graph/<path> of the web app, as the browser (its cookie: its login) '''
    try:
        response = requests.get(f'{SKM_WEB_URL}/api/pss/graph/{path}', params=params, timeout=API_TIMEOUT,
                                headers={'Cookie': request.headers.get('Cookie', '')})
    except requests.RequestException:
        raise APIError('PSS is not reachable at the moment; please try again later.', 503)
    try:
        data = response.json()
    except ValueError:
        data = {}
    if not response.ok:
        status = response.status_code if response.status_code in (400, 503) else 502
        raise APIError(data.get('message') or 'PSS could not answer this search.', status)
    return data


@bp.errorhandler(APIError)
def api_error(e):
    return jsonify({'error': e.message}), e.status


def query_data():
    data = request.get_json(silent=True) or {}
    nodes = data.get('nodes')
    if not isinstance(nodes, list) or not nodes or not all(isinstance(n, str) for n in nodes):
        raise APIError('Invalid query data', 400)
    return data, nodes


@bp.route('/search', methods=['POST'])
def search():
    ''' {"nodes": [...], "directed_search": bool, "force_neighbourhood": bool}: one node's neighbourhood, or
    the shortest paths between several (force_neighbourhood: their neighbourhood) '''
    data, nodes = query_data()
    result = api('search', {'id': nodes, 'directed': 'true' if data.get('directed_search') else 'false',
                            'mode': 'neighbourhood' if data.get('force_neighbourhood') else 'auto'})
    return utils.graph2json(result)


@bp.route('/expand', methods=['POST'])
def expand():
    ''' {"nodes": [id]}: a reaction with its participants, an entity with its reactions and theirs '''
    _, nodes = query_data()
    json_data = utils.graph2json(api('expand', {'id': nodes[0]}))
    json_data['network']['potential_edges'] = []      # (all edges between the nodes are in 'edges')
    return json_data


@bp.route('/autocomplete')
def autocomplete():
    ''' ?q=: the nodes matching the text, for the search box '''
    text = request.args.get('q', '').strip()
    if len(text) < 2:
        return {'node_data': []}
    result = api('autocomplete', {'q': text, 'limit': request.args.get('limit', 50)})
    return {'node_data': [utils.autocomplete_row(row) for row in result.get('elements', [])]}


@bp.route('/')
def main():
    return render_template('index.html', logged_in=member())


def member():
    ''' whether the browser is logged in to SKM (the API's access level), for the visitor/member badge '''
    try:
        return api('access', {}).get('access') == 'restricted'
    except APIError:
        return False


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    # web analytics: the Umami instance of skm.nib.si (no tag without a website id)
    app.config['UMAMI_SCRIPT_URL'] = os.environ.get('UMAMI_SCRIPT_URL', 'https://skm.nib.si/analytics/script.js')
    app.config['UMAMI_WEBSITE_ID'] = os.environ.get('UMAMI_WEBSITE_ID', '')
    if test_config:
        app.config.update(test_config)
    app.register_blueprint(bp)
    return app


app = create_app()
