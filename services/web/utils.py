'''
The PSS Explorer's networks: the web app's graph API answers (pss-export's graph queries: nodes and edges
with their database properties) as vis.js nodes and edges, with the Explorer's styles.

Values are passed on as they are (plain text); the page escapes them where it puts them into HTML.
'''
import html

SPECIES = [
    "ath",
    "osa",
    "stu",
    "sly",
    "nta",
    "ptr",
    "vvi",
    'mdo',
    'pdul',
    'parm',
    'pavi',
    'pcer',
    'ppe',
    'psib',
    'pcox',
]


EDGE_STYLE = {
    'ACTIVATES':  {
        'color': {'color': "#008040", 'hover': '#008040', 'highlight':'#008040'},
        'arrows': {'to': {'enabled': True, 'type': 'circle'}},
    },
    'INHIBITS': {
        'color': {'color': "#cd0000", 'hover': '#cd0000', 'highlight':'#cd0000'},
        'arrows': {'to': {'enabled': True, 'type': 'bar'}}
    },
    'SUBSTRATE': {
        'color': {'color': "#5d5d5d", 'hover': '#5d5d5d', 'highlight':'#5d5d5d'},
        'arrows': {'to': {'enabled': True, 'type': 'arrow'}}
    },
    'TRANSLOCATE_FROM': {
        'color': {'color': "#5d5d5d", 'hover': '#5d5d5d', 'highlight':'#5d5d5d'},
        'arrows': {'to': {'enabled': True, 'type': 'arrow'}}
    },
    'PRODUCT': {
        'color': {'color': "#5d5d5d", 'hover': '#5d5d5d', 'highlight':'#5d5d5d'},
        'arrows': {'to': {'enabled': True, 'type': 'arrow'}}
    },
    'TRANSLOCATE_TO': {
        'color': {'color': "#5d5d5d", 'hover': '#5d5d5d', 'highlight':'#5d5d5d'},
        'arrows': {'to': {'enabled': True, 'type': 'arrow'}}
    },
    'default': {
        'color': {'color': "#000000", 'hover': '#000000', 'highlight':'#000000'},
        'arrows': {'to': {'enabled': True, 'type': 'arrow'}}
    },
}

NODE_STYLE = {
    'Complex': {
        'shape': 'box',
        'color': {'background': '#9cd6e4', 'border': '#40b0cb'}
    },
    # plant genes -- shades of green,
    'PlantCoding': {
        'shape': 'circle',
        'color': {'background': '#66CDAA', 'border': '#48c39a'}
    },
    'PlantNonCoding': {
        'shape': 'box',
        'color': {'background': '#98FB98', 'border': '#057c05'}
    },
    'PlantAbstract': {
        'shape': 'box',
        'color': {'background': '#3cb371', 'border': '#2d8755'}
    },
    # bad guys -- shades of brown/orange,
    'ForeignCoding': {
        'shape': 'box',
        'color': {'background': '#f4a460', 'border': '#ef7a17'}
    },
    'ForeignNonCoding': {
        'shape': 'box',
        'color': {'background': '#f5deb3', 'border': '#e3a228'}
    },
    'ForeignAbstract': {
        'shape': 'box',
        'color': {'background': '#bc8f8f', 'border': '#a66a6a'}
    },
    'ForeignEntity': {
        'shape': 'box',
        'color': {'background': '#cd853f', 'border': '#965e27'}
    },
    'ForeignAbiotic': {
        'shape': 'box',
        'color': {'background': '#cd3f40', 'border': '#a62b2c'}
    },
    'Metabolite': {
        'shape': 'box',
        'color': {'background': '#fff0f5', 'border': '#ff6799'}
    },
    'Process': {
        'shape': 'box',
        'color': {'background': '#c4bcff', 'border': '#6e5aff'}
    },
    # "other" type of node,
    'Reaction': {
        'shape': 'box',
        'margin':5,
        'color': {'background': '#4169e1', 'border': '#122a73'},
        'font':  {'color': "White",
                  'multi': 'html'},
        'widthConstraint': 85
    },
    # every one else,
    'default': {
        'shape': 'box',
        'color': {'background': 'White', 'border': '#6c7881'}
    }
}


def edge_style(edge):

    edge_type = edge['label']

    if edge_type in EDGE_STYLE:
        return {
            'label': edge_type.replace('_', ' '),
            'color': EDGE_STYLE[edge_type]['color'],
            'arrows': EDGE_STYLE[edge_type]['arrows']
        }
    else:
        return {
            'label': edge_type.replace('_', ' '),
            'color': EDGE_STYLE["default"]['color'],
            'arrows': EDGE_STYLE["default"]['arrows']
        }


# the fields of an edge sent to the browser (the reaction graph's edge fields)
EDGE_ATTRIBUTES = ['role', 'location', 'location_putative', 'organ', 'organ_putative', 'form', 'identifiers']

# style groups of the node types that have none of their own
GROUP = {'reaction': 'Reaction', 'MetaboliteFamily': 'Metabolite'}

# node fields for the page: text, and lists
TEXT_FIELDS = ['short_name', 'description', 'evidence_sentence', 'reaction_type', 'functional_cluster_id',
               'reaction_id', 'pathway', 'reaction_mechanism', 'reaction_effect']
LIST_FIELDS = ['synonyms', 'external_links', 'mapman']


def node_group(node_type):
    return GROUP.get(node_type, node_type)


def text(value):
    ''' a text field as plain text: some descriptions and evidence sentences have HTML entities (&#946;) '''
    return html.unescape(value) if isinstance(value, str) else ('' if value is None else str(value))


def edge_data(edge):
    ''' An edge for the browser '''
    attrs = {**edge, 'label': edge['edge_type']}
    return {**{k: edge.get(k) for k in EDGE_ATTRIBUTES}, **edge_style(attrs),
            'from': edge['source'], 'to': edge['target'], 'reaction_id': edge.get('reaction_id')}


def node_data(node, query_nodes=()):
    ''' A node for the browser '''
    group = node_group(node['node_type'])
    style = NODE_STYLE.get(group, NODE_STYLE['default'])
    data = {'id': node['id'], 'name': node['id'], 'type': group,
            'label': text(node.get('display_label') or node['id']),
            **{field: text(node.get(field)) for field in TEXT_FIELDS},
            **{field: [text(x) for x in node.get(field) or []] for field in LIST_FIELDS}}
    if group == 'Reaction':
        data['reaction_id'] = node['id']
        # vis.js draws the label on the canvas (multi: 'html' only reads <b>, <i>, <code>)
        data['label'] = f"<b>{data['label']}</b>\n{data['reaction_type']}"

    data['_homologues'] = {sp: ', '.join(node[f'{sp}_homologues']) for sp in SPECIES
                           if node.get(f'{sp}_homologues')}
    if data['_homologues']:
        data['color'] = {'background': style['color']['background'], 'border': style['color']['border']}
    else:
        data['group'] = group if group in NODE_STYLE else 'default'

    data['query_node'] = node['id'] in query_nodes
    if data['query_node']:
        data['color'] = {'background': style['color']['background'], 'border': 'red',
                         'highlight': {'border': 'red'}, 'hover': {'border': 'red'}}   # (vis.js ignores these two)
        data['borderWidth'] = 2
    return data


def graph2json(result):
    ''' The API's graph ({"nodes", "edges", "query", "missing", "truncated"}) for the page '''
    query_nodes = set(result.get('query', []))
    nodes = [node_data(node, query_nodes) for node in result.get('nodes', [])]
    # every style (the groups of nodes added later by expanding, too)
    groups = {group: style for group, style in NODE_STYLE.items()}
    for node in nodes:
        groups.setdefault(node['type'], NODE_STYLE['default'])
    return {'network': {'nodes': nodes, 'edges': [edge_data(edge) for edge in result.get('edges', [])]},
            'groups': groups, 'missing': result.get('missing', []), 'truncated': result.get('truncated', False)}


def autocomplete_row(row):
    ''' An autocomplete answer for the search box '''
    return {'id': row['id'], 'name': row['id'], 'label': text(row.get('display_label') or row['id']),
            'reaction_id': row['id'] if row.get('node_type') == 'reaction' else '',
            'synonyms': ', '.join(row.get('synonyms') or []),
            'external_links': ', '.join(row.get('external_links') or []),
            'description': text(row.get('description')), 'evidence_sentence': text(row.get('evidence_sentence')),
            'functional_cluster_id': row.get('functional_cluster_id') or '',
            'genes': row.get('matched_genes') or []}
