'''
The Explorer as a client of the web app's graph API (/api/pss/graph), with a fake API: the requests it makes
(the browser's cookie, the parameters, a timeout), the answers turned into vis.js networks, and errors.
'''
import pytest
import requests

import app as explorer

WRKY33 = {'id': 'WRKY33[fc00166]', 'name': 'WRKY33[fc00166]', 'node_type': 'PlantCoding',
          'display_label': 'WRKY33', 'short_name': 'WRKY33', 'synonyms': ['WRKY33', 'ATWRKY33'],
          'functional_cluster_id': 'fc00166', 'description': 'WRKY &#946; <script>x</script>',
          'external_links': [], 'mapman': ['26.11_External stimuli response'],
          'ath_homologues': ['AT2G38470'], 'stu_homologues': ['SOLTU.DM.09G009490'], 'curated': True}
ABA = {'id': 'ABA', 'name': 'ABA', 'node_type': 'Metabolite', 'display_label': 'ABA', 'synonyms': []}
RX = {'id': 'rx00160', 'reaction_id': 'rx00160', 'node_type': 'reaction', 'display_label': 'rx00160',
      'reaction_type': 'binding/oligomerisation', 'external_links': ['doi:10.1/x']}
EDGE = {'source': 'WRKY33[fc00166]', 'target': 'rx00160', 'edge_type': 'ACTIVATES', 'reaction_id': 'rx00160',
        'role': 'stimulator', 'form': 'protein_active', 'location': 'nucleus', 'location_putative': False,
        'organ': None, 'organ_putative': False, 'identifiers': []}
GRAPH = {'nodes': [WRKY33, ABA, RX], 'edges': [EDGE], 'query': ['WRKY33[fc00166]'], 'missing': ['nope'],
         'truncated': False}


class Response:
    def __init__(self, data, status=200):
        self.data, self.status_code, self.ok = data, status, status < 400

    def json(self):
        if self.data is None:
            raise ValueError('not JSON')
        return self.data


@pytest.fixture
def api(monkeypatch):
    ''' the fake API: calls recorded, answer settable '''
    state = {'calls': [], 'answer': Response(GRAPH)}

    def get(url, params=None, timeout=None, headers=None):
        state['calls'].append({'url': url, 'params': params, 'timeout': timeout, 'headers': headers})
        if isinstance(state['answer'], Exception):
            raise state['answer']
        return state['answer']
    monkeypatch.setattr(explorer.requests, 'get', get)
    return state


@pytest.fixture
def client():
    return explorer.create_app({'TESTING': True}).test_client()


def test_search(api, client):
    client.set_cookie('session', 'abc')
    data = client.post('/biomine/search', json={'nodes': ['WRKY33[fc00166]', 'nope'], 'directed_search': True}).json
    call = api['calls'][0]
    assert call['url'] == 'http://web:5000/api/pss/graph/search'
    assert call['params'] == {'id': ['WRKY33[fc00166]', 'nope'], 'directed': 'true', 'mode': 'auto'}
    assert 'session=abc' in call['headers']['Cookie']
    assert call['timeout'] == explorer.API_TIMEOUT
    assert data['missing'] == ['nope'] and data['truncated'] is False

    nodes = {n['id']: n for n in data['network']['nodes']}
    wrky = nodes['WRKY33[fc00166]']
    assert wrky['query_node'] and wrky['color']['border'] == 'red'
    assert wrky['_homologues'] == {'ath': 'AT2G38470', 'stu': 'SOLTU.DM.09G009490'}
    assert 'group' not in wrky                                  # drawn as a circle with its species
    assert wrky['description'] == 'WRKY β <script>x</script>'   # plain text (the page escapes it)
    assert wrky['mapman'] == ['26.11_External stimuli response']
    assert nodes['ABA']['group'] == 'Metabolite' and not nodes['ABA']['query_node']
    assert nodes['rx00160']['label'] == '<b>rx00160</b>\nbinding/oligomerisation'
    assert nodes['rx00160']['reaction_id'] == 'rx00160' and nodes['rx00160']['group'] == 'Reaction'

    edge, = data['network']['edges']
    assert (edge['from'], edge['to'], edge['label'], edge['role']) == ('WRKY33[fc00166]', 'rx00160', 'ACTIVATES', 'stimulator')
    assert edge['arrows']['to']['type'] == 'circle'
    assert {'Reaction', 'Metabolite', 'PlantCoding', 'default'} <= set(data['groups'])


def test_search_neighbourhood(api, client):
    client.post('/biomine/search', json={'nodes': ['A', 'B'], 'force_neighbourhood': True})
    assert api['calls'][0]['params'] == {'id': ['A', 'B'], 'directed': 'false', 'mode': 'neighbourhood'}


def test_expand(api, client):
    data = client.post('/biomine/expand', json={'nodes': ['rx00160']}).json
    assert api['calls'][0]['params'] == {'id': 'rx00160'}
    assert data['network']['potential_edges'] == [] and len(data['network']['nodes']) == 3


def test_autocomplete(api, client):
    api['answer'] = Response({'elements': [{**WRKY33, 'matched_genes': ['AT2G38470']}, RX]})
    rows = client.get('/biomine/autocomplete?q=at2g38').json['node_data']
    assert api['calls'][0]['params'] == {'q': 'at2g38', 'limit': 50}
    assert rows[0]['name'] == 'WRKY33[fc00166]' and rows[0]['synonyms'] == 'WRKY33, ATWRKY33'
    assert rows[0]['genes'] == ['AT2G38470'] and rows[0]['reaction_id'] == ''
    assert rows[1]['reaction_id'] == 'rx00160' and rows[1]['external_links'] == 'doi:10.1/x'


def test_autocomplete_short(api, client):
    assert client.get('/biomine/autocomplete?q=a').json == {'node_data': []}
    assert api['calls'] == []


@pytest.mark.parametrize('answer, status, message', [
    (Response({'message': 'the search took too long; try fewer nodes'}, 503), 503, 'the search took too long; try fewer nodes'),
    (Response({'message': 'at most 10 node ids'}, 400), 400, 'at most 10 node ids'),
    (Response(None, 500), 502, 'PSS could not answer this search.'),
    (requests.ConnectionError('down'), 503, 'PSS is not reachable at the moment; please try again later.'),
    (requests.Timeout('slow'), 503, 'PSS is not reachable at the moment; please try again later.'),
])
def test_errors(api, client, answer, status, message):
    api['answer'] = answer
    response = client.post('/biomine/search', json={'nodes': ['A']})
    assert response.status_code == status and response.json == {'error': message}


@pytest.mark.parametrize('body', [None, {}, {'nodes': []}, {'nodes': 'A'}, {'nodes': [1]}])
def test_bad_query(api, client, body):
    response = client.post('/biomine/search', json=body)
    assert response.status_code == 400 and api['calls'] == []


@pytest.mark.parametrize('answer, badge', [(Response({'access': 'restricted'}), 'member'),
                                           (Response({'access': 'public'}), 'visitor'),
                                           (requests.ConnectionError('down'), 'visitor')])
def test_page(api, client, answer, badge):
    api['answer'] = answer
    page = client.get('/biomine/').get_data(as_text=True)
    assert api['calls'][0]['url'] == 'http://web:5000/api/pss/graph/access'
    assert badge in page.split('bi-person')[1][:300]
    assert 'Set-Cookie' not in client.get('/biomine/').headers   # the Explorer has no session of its own
