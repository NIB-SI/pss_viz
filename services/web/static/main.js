// prevents dialog closing immediately when page navigates
vex.defaultOptions.closeAllOnPopState = false;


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
    'pcox'
]

NODE_ANNOT_DATA = ['id', 'name', 'short_name', 'label', 'type','description','synonyms','evidence_sentence','external_links','reaction_type', 'functional_cluster_id', 'reaction_id'];
SPECIES.forEach(function(sp){
    NODE_ANNOT_DATA.push(`${sp}_homologues`)
})

var netviz = {
    nodes: undefined,
    edges: undefined,
    network: undefined,
    isFrozen: false,
    newNodes: undefined,
    newEdges: undefined
};

// the nodes the search box has offered (from /biomine/autocomplete), by id
var node_search_data_dict = {};
// the search box's matches per text typed: id -> rank (0: the server's best match)
var matches_by_query = {};
var select = null;

format.extend (String.prototype, {});

function truncateString(str, length) {
    return str.length > length ? str.substring(0, length - 3) + '...' : str
}

// Below from https://stackoverflow.com/a/78550846/4996681
function addQueryParam(key, value) {
    // Get the current URL
    let url = new URL(window.location);

    // Add or update the query parameter
    url.searchParams.append(key, value);

    // Update the URL without reloading the page
    history.pushState({}, '', url);
}

function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// MapMan bins (GoMapMan 2, MapMan4) of a functional cluster's Arabidopsis genes, "<code>_<full name>" (the
// names of the bin and its parents joined with '.'): per bin its parents (small, muted), then the code and the
// bin's own name (as plain text, e.g. in the hover tooltip: "<code> <name> (<parents>); ...")
function mapmanHtml(bins) {
    return (bins || []).map(function(bin) {
        const i = bin.indexOf('_');
        const code = bin.slice(0, i), names = bin.slice(i + 1).split('.');
        const name = names.pop();
        return '<div class="mapman-bin" title="{}">'.format(escapeHtml(bin)) +
               '<div><span class="mapman-code">{}</span> {}</div>'.format(escapeHtml(code), escapeHtml(name)) +
               (names.length ? '<div class="mapman-path"> ({})</div>'.format(names.map(escapeHtml).join(' › ')) : '') +
               '<span class="visually-hidden">; </span></div>';
    }).join('');
}

// the identifiers.org prefixes of PSS external links, and the databases without an identifiers.org namespace
const IDENTIFIERS_ORG_PREFIXES = new Set(['doi', 'pubmed', 'pmc', 'chebi', 'pubchem.compound', 'kegg', 'biocyc',
    'uniprot', 'go', 'ec-code', 'interpro', 'mirbase', 'eggnog', 'insdc', 'ena.embl', 'tair.name', 'taxonomy', 'skm']);
const OTHER_LINK_URLS = {'aracyc': 'https://pmn.plantcyc.org/ARA/new-image?object={}'};

// the URL of an external link (identifiers.org for CURIEs), or null (invented:, conceptual:, ...)
function externalLinkUrl(source, identifier, link) {
    const prefix = source.toLowerCase();
    if (IDENTIFIERS_ORG_PREFIXES.has(prefix)) {
        return 'https://identifiers.org/{}'.format(encodeURI(link));
    }
    if (prefix in OTHER_LINK_URLS) {
        return OTHER_LINK_URLS[prefix].format(encodeURIComponent(identifier));
    }
    return null;
}

// the server's message (e.g. "the search took too long"), or a default one
function serverError(jqXhr, otherwise) {
    return (jqXhr.responseJSON && jqXhr.responseJSON.error) || otherwise;
}

// a node of the search box (from /biomine/autocomplete) by its reaction_id, functional_cluster_id or name
function resolveNode(key, value) {
    return $.getJSON('/biomine/autocomplete', {q: value, limit: 100}).then(function(data) {
        return data.node_data.find(function(node) {
            return key == 'node' ? node.id == value : node[key] == value;
        }) || null;
    }, function() { return null; });
}

function parseExternalLink(s) {
    var i = s.indexOf(':');
    var source = s.slice(0, i);
    var identifier = s.slice(i+1);
    return [source, identifier]
}


$(window).resize(function() {
    scale();
});

$( document ).ready(function() {

    $('#add2selected').click(function(){
        var selected_values = select[0].selectize.getValue();
        var maxlen = 30;
        // console.log(selected_values);
        selected_values.forEach(function (item, index) {
            let node = node_search_data_dict[item];

            let title = escapeHtml(node.label);
            let node_name = '<small><strong>Name: </strong>{}</small>'.format(escapeHtml(v.truncate(node.name, maxlen)));
            let functional_cluster_id = node.functional_cluster_id.length>0 ? '<small><strong>FC identifier: </strong>{}</small>'.format(escapeHtml(node.functional_cluster_id)) : "";
            let description = node.description.length>0 ? '<small><strong>Description: </strong>{}</small>'.format(escapeHtml(node.description)) : "";
            let evidence = node.evidence_sentence.length>0 ? '<small><strong>Evidence: </strong>{}</small>'.format(escapeHtml(v.truncate(node.evidence_sentence, 100))) : "";
            let synonyms = node.synonyms.length>0 ? '<small><strong>Synonyms: </strong>{}</small>'.format(escapeHtml(node.synonyms)) : "";
            let node_id = '<div style="font-size:0px;" class="node_id">{}</div>'.format(escapeHtml(node.id));
            let list_item = '<a href="#" class="list-group-item list-group-item-action">\
                <div class="d-flex w-100 justify-content-between">\
                <h5 class="mb-1">{}</h5>\
                <button type="button" class="btn btn-link btn-sm float-end p-0 m-0"><i class="bi-x-circle" style="color: red;"></i></button>\
                </div>\
                {}\
                {}\
                {}\
                {}\
                {}\
                {}\
                </a>'.format(title, node_name, functional_cluster_id, description, evidence, synonyms, node_id);

         $('#queryList').append(list_item);
         // scroll to bottom
         let element = $('#queryList')[0];
         element.scrollTop = element.scrollHeight;

         select[0].selectize.clear();
         $(".list-group-item button").click(function(){
           $(this).parent().parent().remove();
         })

        });
    });

    select = $('#queryInput').selectize({
        options: [],
        maxItems: null,
        closeAfterSelect: true,
        valueField: "id",
        labelField: "name",
        searchField: ['name'],
        highlight: false,
        // the matches come from the server (PSS, live), best first: only those of the text typed, as they are
        loadThrottle: 300,
        score: function(query) {
            // the server's ranking: its first match scores 1, the next 1/2, ...; other options are hidden
            const ranks = matches_by_query[query] || new Map();
            return function(item) {
                const rank = ranks.get(item.id);
                return rank === undefined ? 0 : 1 / (1 + rank);
            };
        },
        sortField: [{field: '$score', direction: 'desc'}],
        load: function(query, callback) {
            const box = this;
            if (query.trim().length < 2) {
                return callback();
            }
            $.getJSON('/biomine/autocomplete', {q: query}).done(function(data) {
                data.node_data.forEach(function(node) {
                    node_search_data_dict[node.id] = node;
                    if (node.id in box.options) {
                        box.updateOption(node.id, node);    // (e.g. the gene ids matching this text)
                    }
                });
                matches_by_query[query] = new Map(data.node_data.map((node, i) => [node.id, i]));
                box.lastQuery = null;      // (selectize keeps the results per text: search again)
                callback(data.node_data);
            }).fail(function() { callback(); });
        },
        render: {
        //   item: function (item, escape) {
        //     return "<div>" + (item.name ? '<span class="name">' + escape(item.name) + "</span>" : "") + (item.description ? '<span class="email">' + escape(item.email) + "</span>" : "") + "</div>";
        // },
          option: function (item, escape) {
            let maxlen = 50;
            let name = '<span class="name"> {} </span>'.format(v.truncate(escape(item.name), maxlen));
            let functional_cluster_id = item.functional_cluster_id.length>0 ? '<span class="caption"> <strong>fc identifier:</strong> {} </span>'.format(escape(item.functional_cluster_id)) : "";
            let description = item.description.length>0 ? '<span class="caption"> <strong>description:</strong> {} </span>'.format(v.truncate(escape(item.description), maxlen - 'description:'.length)) : "";
            let synonyms = item.synonyms.length>0 ? '<span class="caption"> <strong>synonyms:</strong> {} </span>'.format(v.truncate(escape(item.synonyms), maxlen - 'synonyms:'.length)) : "";
            let evidence_sentence = item.evidence_sentence.length>0 ? '<span class="caption"> <strong>evidence:</strong> {} </span>'.format(v.truncate(escape(item.evidence_sentence), maxlen - 'evidence:'.length)) : "";
            let links = item.external_links.split(', ').filter(x => x && !x.startsWith('other:')).join(', ');
            let external_links = links.length>0 ? '<span class="caption"> <strong>external links:</strong> {} </span>'.format(v.truncate(escape(links), maxlen - 'external links:'.length)) : "";
            // the cluster's gene ids that match the query (searching by gene id)
            let matching = item.genes || [];
            let genes = matching.length>0 ? '<span class="caption"> <strong>gene:</strong> {} </span>'.format(escape(v.truncate(matching.join(', '), maxlen - 'gene:'.length))) : "";
            return '<div>\
            {}\
            {}\
            {}\
            {}\
            {}\
            {}\
            {}\
            </div>'.format(name, genes, functional_cluster_id, description, synonyms, evidence_sentence, external_links);
          },
        }
    });

    $('#searchButton').click(function(){
        if($('.node_id').toArray().length==0){
            console.log("no items")
            return;
        }

        var directed_search = $("#directed_search").is(":checked")
        var force_neighbourhood = $("#force_neighbourhood").is(":checked");

        $.ajax({
          url: "/biomine/search",
          dataType: 'json',
          type: "POST",
          contentType: 'application/json; charset=utf-8',
          processData: false,
          data: JSON.stringify({
            'nodes': $('.node_id').toArray().map(x => $(x).text()),
            "directed_search":directed_search,
            "force_neighbourhood":force_neighbourhood
          }),
          success: function( data, textStatus, jQxhr ){
              drawNetwork(data);
              let notes = [];
              if (data.missing && data.missing.length) {
                  notes.push('Not found: ' + data.missing.map(escapeHtml).join(', '));
              }
              if (data.truncated) {
                  notes.push('The result is too large: only part of it is shown. Try fewer nodes, or a search without "Force a neighbourhood search".');
              }
              if (notes.length) {
                  vex.dialog.alert({unsafeMessage: notes.join('<br><br>')});
              }
          },
          error: function( jqXhr, textStatus, errorThrown ){
              vex.dialog.alert(serverError(jqXhr, 'Server error while loading the network.'));
          }
        });


        // URL
        window.history.replaceState({}, '', window.location.pathname);
        if (directed_search){
            addQueryParam("directed_search", directed_search)
        }
        if (force_neighbourhood){
            addQueryParam("force_neighbourhood", force_neighbourhood)
        }
        $('.node_id').toArray().map(x => $(x).text()).forEach((item, i) => {
            let node = node_search_data_dict[item] || {id: item};
            if (node.functional_cluster_id){
                addQueryParam("functional_cluster_id", node.functional_cluster_id)
            } else if (node.reaction_id){
                addQueryParam("reaction_id", node.reaction_id)
            } else {
                addQueryParam("node", node.id)
            }
        })
    });


    $("#showTooltipsCbox").change(function() {
        if (netviz.network) {
            if (this.checked) {
                netviz.network.setOptions({interaction:{tooltipDelay:200}});
            }
            else {
                netviz.network.setOptions({interaction:{tooltipDelay:3600000}});
            }
        }
    });
    $("#showTooltipsCbox").prop("checked", false);

    scale();
    initContextMenus();


    $('#showSpecies').change(function() {
        toggleSpeciesLabels();
    });

    $(document).on('click', '.collapsible-header', function() {
        $(this).parent().toggleClass('open');
    });

    // create network based on URL parameters
    urlParams = new URLSearchParams(window.location.search);

    var directed_search = urlParams.get('directed_search')
    if (directed_search){
        $( "#directed_search" ).prop( "checked", true );
    }

    var force_neighbourhood = urlParams.get('force_neighbourhood')
    if (force_neighbourhood){
        $( "#force_neighbourhood" ).prop( "checked", true );
    }

    // reaction_id=, functional_cluster_id= and node= (a name): to the query, then search
    var wanted = [];
    ['reaction_id', 'functional_cluster_id', 'node'].forEach(function(key) {
        urlParams.getAll(key).filter(x => x !== '').forEach(x => wanted.push([key, x]));
    });
    Promise.all(wanted.map(([key, value]) => resolveNode(key, value))).then(function(nodes) {
        nodes.forEach(function(node, i) {
            if (node == null) {
                vex.dialog.alert(wanted[i][1] + ' is not a valid ' + wanted[i][0]);
                return;
            }
            node_search_data_dict[node.id] = node;
            select[0].selectize.addOption(node);
            select[0].selectize.addItem(node.id);
            $('#add2selected').click();
        });
        $('#searchButton').click();
    });

    $('#saveAsDropdown a').click(function(){
        if ($(this).attr('href') == '#nodes') {
            export_nodes();
        }
        else if ($(this).attr('href') == '#edges') {
            export_edges();
        }
        else if ($(this).attr('href') == '#png') {
            export_png();
        }
        else if ($(this).attr('href') == '#json') {
            export_json();
        }
        else if ($(this).attr('href') == '#reactions') {
            export_reactions();
        }
    });
});


function drawNetwork(graphdata){
    netviz.nodes = new vis.DataSet(graphdata.network.nodes);
    netviz.edges = new vis.DataSet(graphdata.network.edges);

    // create a network
    var container = document.getElementById('networkView');

    // provide the data in the vis format
    var data = {
        nodes: netviz.nodes,
        edges: netviz.edges
    };

    netviz_options['groups'] = graphdata.groups

    if ( $("#hierarchical_layout").is(":checked")){
    netviz_options['layout']['hierarchical'] = {
        enabled:true,
        direction: 'UD'
      }
    } else {
        netviz_options['layout']['hierarchical'] = false
    }


    postprocess_edges(data.edges);
    postprocess_nodes(data.nodes, graphdata.groups);
    netviz.network = new vis.Network(container, data, netviz_options);
    netviz.network.on('dragStart', onDragStart);
    netviz.network.on('dragEnd', onDragEnd);

    netviz.network.on("doubleClick", onDoubleClick);

    toggleSpeciesLabels()

    // network.on("stabilized", function (params) {
    //     network.fit({animation: {duration: 500}});
    //    });
}

function postprocess_edge(item) {
    let maxlen = 100;
    let header = '<table class="table table-striped table-bordered tooltip_table">\
                  <tbody>';
    let footer = '</tbody>\
                  </table>';

    // the participant's (pss-export reaction graph edge fields)
    let putative = (value, isPutative) => value == null ? null : value + (isPutative ? ' (putative)' : '');
    let data = [['Role', item.role],
                ['Form', item.form],
                ['Location/organelle', putative(item.location, item.location_putative)],
                ['Organ/tissue', putative(item.organ, item.organ_putative)],
                ['Identifiers', item.identifiers && item.identifiers.length ? item.identifiers.join(', ') : null]
    ];

    let table = '';
    data.forEach(function (item, index) {
        if (item[1] !=null) {
            let row = '<tr>\
                            <td><strong>{}</strong></td>\
                            <td class="text-wrap">{}</td>\
                       </tr>'.format(item[0], escapeHtml(String(item[1])));
            table += row;
        }
    });
    table = header + table + footer;
    title = "<div><strong>Edge info table</strong></div>"
    item.title = htmlTitle(title + table);
    return item;
}

function postprocess_edges(edges) {
    edges.forEach((item, i) => {
        edges[i] = postprocess_edge(item);
    });
}


function postprocess_node(item, groups) {

    let maxlen = 500;
    let header = '<table class="table table-striped table-bordered tooltip_table w-100" style="table-layout: fixed;">\
                  <tbody>';
    let footer = '</tbody>\
                  </table>';
    // values are HTML: data escaped
    let e = (s) => escapeHtml(s == null ? '' : s);
    let data = [['Name', e(v.truncate(item.name, 30))],
                ['Type', e(item.type)],
                ['Reaction type', e(item.reaction_type)],
                ['FunctionalCluster id', e(item.functional_cluster_id)],
                ['Description', e(v.truncate(item.description, maxlen))],
                ['Synonyms', e(v.truncate(item.synonyms.join(', '), maxlen))],
                ['Evidence', e(v.truncate(item.evidence_sentence, maxlen))],
                ['Mechanism', e(item.reaction_mechanism)],
                ['Effect', e(item.reaction_effect)],
                ['Pathway', e(item.pathway)],
                ['MapMan', mapmanHtml(item.mapman)]
    ]

    // external links are identifiers.org CURIEs (#42): CHEBI:15653, pubmed:29934298, biocyc:META:CPD-728, ...
    external_links = [];
    for (let x of item.external_links) {
        var [source, identifier] = parseExternalLink(x)
        if (source == "other") {
            continue;     // other:<free text> (e.g. other:db) is no link
        }
        external_links.push([x, externalLinkUrl(source, identifier, x)])
    }

    has_homologues = false
    for (let sp in item._homologues) {
        // s = v.truncate(item._homologues[sp], maxlen)
        // every gene links to its GoMapMan 2 gene page (Arabidopsis genes also to TAIR)
        s = item._homologues[sp].split(", ").map(gene => gene.trim()).filter(gene => gene).map(function (gene) {
            let html = '<a target="_blank" href="https://gomapman2.nib.si/gene-details/{}">{}</a>'.format(
                encodeURIComponent(gene), escapeHtml(gene));
            if (sp == "ath") {
                html += ' <a target="_blank" class="gene-link-extra" href="https://www.arabidopsis.org/servlets/TairObject?name={}&type=locus">TAIR</a>'.format(
                    encodeURIComponent(gene));
            }
            return html;
        }).join(", ");

        if (sp=="ath") {

            // add identifier to KnetMiner params list
            knetminer_params = jQuery.param({list:item._homologues[sp]})
            external_links.push(['Knetminer ({})'.format(sp), 'https://app.knetminer.com/plants-lite/Arabidopsis_thaliana?{}'.format(knetminer_params)])

            // add identifiers individually to CKN params list
            ckn_params = jQuery.param({identifier:item._homologues[sp].split(", ").map(x => x.trim())}, true)
            external_links.push(['CKN ({})'.format(sp), '/ckn/?{}'.format(ckn_params)])


        } else {
            knetminer_params = [];
            ckn_params = [];
        }

        data.push(['{}_homologues'.format(sp), s]);

        item.has_homologues = true;
    }

    if (external_links.length>0){
        console.log(external_links)
        // join each [title, url] in externalinks as styled button links
        // title upto n characters long
        title_length = 20;
        external_links = external_links.filter(x => x[0] != null).map(x => {
            let title = x[0];
            if (title.length > title_length) {
                title = truncateString(title, title_length);
            }
            title = escapeHtml(title);
            let url = x[1];
            if (url == null || url == undefined) {
                s = '<a class="btn btn-outline-success disabled btn-sm btn-text">{}</a>'.format(title);
            } else {
                s = '<a target="_blank" rel="noopener" class="btn btn-success btn-sm btn-text" href="{}">{}</a>'.format(escapeHtml(url), title);
            }
            return s;
        });
        external_links_str = '<div class="d-grid gap-2 d-md-block">' + external_links.join(' ') + '</div>';
        data.push(['External links', external_links_str]);
    }

    if (item.type == "Reaction"){
        title = "<div><h4>Reaction info table</h4></div>"
    } else {
        title = "<div><h4>Node info table</h4></div>"
    }

    item.contextData = htmlTitle(title + renderNodeContextMenu(data));
    item.title = htmlTitle(title + renderNodeHoverTooltip(data));

    if (item.has_homologues){
        annotations = ''
        for (let sp in item._homologues) {
            annotations = annotations + " " + sp + " "
        }

        fill = groups[item.type]['color']['background']
        if (item.query_node){
            stroke = 'red';
            stroke_width='5';
        }
        else {
            stroke = groups[item.type]['color']['border'];
            stroke_width='3';
        }

        // wider than tall to accommodate names outside of circle
        // any wider and the selection zone falls outside of node
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="100">' +
            '<circle fill="' + fill + '"' +
            ' stroke="' + stroke + '"' +
            ' stroke-width="' + stroke_width + '"' +
            ' cx="75" cy="50" r="50"/>' +
            '<text x="50%" y="50%" text-anchor="middle" font-family="arial" font-size="24" dominant-baseline="middle">' +
            escapeHtml(item.label) +
            '</text>' +


            // '<text x=50 y=50>' + item.label + '</text>'
            '</svg>';

        var url = "data:image/svg+xml;charset=utf-8,"+ encodeURIComponent(svg);

        item.image = url;
        item.shape = 'circularImage'
        item.font = {size: 8, align: 'center', vadjust:-8}
        item.size = 30
        item.label = annotations
    }

    return item;
}

function postprocess_nodes(nodes, groups) {
    nodes.forEach((item, i) => {
        // console.log('postproceesing ' + item.label);
        nodes[i] = postprocess_node(item, groups);
    });
}

function htmlTitle(html) {
  const container = document.createElement("div");
  container.classList.add('node_tooltip')
  container.innerHTML = html;
  return container;
}


function renderNodeContextMenu(data) {
    let html = '<div class="node_tooltip_flex">';

    data.forEach(function(item) {
        if (item[1] && item[1].length > 0) {

            const isHomologues = typeof item[0] === "string" && item[0].endsWith("_homologues");

            if (isHomologues) {
                let values = Array.isArray(item[1])
                    ? item[1]
                    : item[1].split(/,\s*/).map(v => v.trim());

                let content = values.map(v => `<div class="line">${v}</div>`).join('');

                html += `
                    <div class="key">${escapeHtml(item[0])}</div>
                    <div class="value">
                        <div class="collapsible">
                            <div class="collapsible-header">
                                ${values.length} entries
                            </div>
                            <div class="collapsible-body">
                                ${content}
                            </div>
                        </div>
                    </div>
                `;
            } else {
                // IMPORTANT: render as-is (no splitting!)
                html += `
                    <div class="key">${escapeHtml(item[0])}</div>
                    <div class="value">${item[1]}</div>
                `;
            }
        }
    });

    html += '</div>';
    return html;
}

function renderNodeHoverTooltip(data) {
    let html = '<div class="node_hover_tooltip">';

    data.forEach(function(item) {
        if (!item[1] || item[1].length === 0) return;

        const key = item[0];

        let value = item[1];

        // flatten arrays / comma strings
        if (Array.isArray(value)) {
            value = value.join(', ');
        } else if (typeof value === "string") {
            value = value.replace(/\s+/g, ' ').trim();
        }

        // as text (the value is HTML: tags removed, entities decoded), then escaped
        const div = document.createElement('div');
        div.innerHTML = value;
        value = div.textContent.slice(0, 120);

        if (key.endsWith("_homologues")) {
            value = `${value.split(',').length} entries: ${value}`;
        }
        value = escapeHtml(value);

        html += `
            <div class="hover_row">
                <span class="hover_key">${escapeHtml(key)}</span>
                <span class="hover_value">${value}</span>
            </div>
        `;
    });

    html += '</div>';
    return html;
}




function scale() {
    $('#networkView').height(verge.viewportH()-80);
    $('#networkView').width($('#networkViewContainer').width());
}

function freezeNodes(state){
    netviz.network.stopSimulation();
    netviz.nodes.forEach(function(node, id){
        netviz.nodes.update({id: id, fixed: state});
    });
    netviz.network.startSimulation();
}


function toggleSpeciesLabels() {
    netviz.speciesLabelsVisible = $('#showSpecies').is(':checked');

    let updates = [];

    netviz.nodes.forEach(function(node) {
        if (node.has_homologues) {
            updates.push({
                id: node.id,
                font: {
                    size: netviz.speciesLabelsVisible ? 8 : 0
                }
            });
        }
    });

    netviz.nodes.update(updates);
}

function onDragStart(obj) {
    if (obj.hasOwnProperty('nodes') && obj.nodes.length==1) {
        var nid = obj.nodes[0];
        netviz.nodes.update({id: nid, fixed: false});
    }
}

function onDragEnd(obj) {
    if (netviz.isFrozen==false)
        return
    var nid = obj.nodes;
    if (obj.hasOwnProperty('nodes') && obj.nodes.length==1) {
        var nid = obj.nodes[0];
        console.log(nid)
        netviz.nodes.update({id: nid, fixed: true});
    }
}


function onDoubleClick (obj) {
    // get the id of the clicked node
    var clickedNodeId = obj.nodes[0];
    expandNode(clickedNodeId)
}

function formatNodeInfoVex(nid) {
    return netviz.nodes.get(nid).contextData;
}

function formatEdgeInfoVex(nid) {
    return netviz.edges.get(nid).title;
}

function edge_present(edges, newEdge) {
    var is_present = false;
    var BreakException = {};

    try {
        edges.forEach((oldEdge, i) => {
            if (newEdge.from == oldEdge.from &&
                newEdge.to == oldEdge.to &&
                newEdge.label == oldEdge.label) {
                    is_present = true;
                    throw BreakException; // break is not available in forEach
                }
        })
    } catch (e) {
        if (e !== BreakException) throw e;
    }
    return is_present;
}

function expandNode(nid) {

    if (!netviz.nodes.getIds().includes(nid)){
        console.log("not a node in the current network")
        return
    }

    $.ajax({
      url: "/biomine/expand",
      async: false,
      dataType: 'json',
      type: "POST",
      contentType: 'application/json; charset=utf-8',
      processData: false,
      data: JSON.stringify({'nodes': [nid]}),
      success: function( data, textStatus, jQxhr ){
          if (data.error) {
              vex.dialog.alert(data.error);
          }
          else {
              let newCounter = 0
              data.network.nodes.forEach((item, i) => {
                  if (!netviz.nodes.get(item.id)) {
                      netviz.nodes.add(postprocess_node(item, data.groups));
                      newCounter += 1;
                  }
                  else {
                      // console.log('Already present ' + item.id + item.label)
                  }
              })

              data.network.edges.forEach((newEdge, i) => {
                  if(!edge_present(netviz.edges, newEdge)) {
                      netviz.edges.add(postprocess_edge(newEdge));
                      newCounter += 1;
                  }
              })

              data.network.potential_edges.forEach((edge, i) => {
                  if(!edge_present(netviz.edges, edge)) {
                      netviz.edges.add(postprocess_edge(edge));
                      newCounter += 1;
                  }
              })

              toggleSpeciesLabels()

              if (newCounter==0) {
                  vex.dialog.alert('No nodes or edges can be added.');
              }
          }
      },
      error: function( jqXhr, textStatus, errorThrown ){
          vex.dialog.alert(serverError(jqXhr, 'Server error while expanding the node.'));
      }
    });
}

function initContextMenus() {
    var canvasMenu = {
        "stop": {name: "Stop simulation"},
        "start" : {name: "Start simulation"}
    };
    var canvasMenu = {
        "freeze": {name: "Freeze positions"},
        // "release" : {name: "Start simulation"}
    };
    var nodeMenuFix = {
        "delete": {name: "Delete"},
        "expand": {name: "Expand"},
        "fix": {name: "Fix position"},
        "info": {name: "Info"}
    };
    var nodeMenuRelease = {
        "delete": {name: "Delete"},
        "expand": {name: "Expand"},
        "release": {name: "Release position"},
        "info": {name: "Info"}
    };
    var edgeMenu = {
        "delete": {name: "Delete"},
        "info": {name: "Info"}
    };

    $.contextMenu({
            selector: 'canvas',
            build: function($trigger, e) {
                // this callback is executed every time the menu is to be shown
                // its results are destroyed every time the menu is hidden
                // e is the original contextmenu event, containing e.pageX and e.pageY (amongst other data)

                var hoveredEdge = undefined;
                var hoveredNode = undefined;
                if (!$.isEmptyObject(netviz.network.selectionHandler.hoverObj.nodes)) {
                    hoveredNode = netviz.network.selectionHandler.hoverObj.nodes[Object.keys(netviz.network.selectionHandler.hoverObj.nodes)[0]];
                }
                else {
                    hoveredNode = undefined;
                }
                if (!$.isEmptyObject(netviz.network.selectionHandler.hoverObj.edges)) {
                    hoveredEdge = netviz.network.selectionHandler.hoverObj.edges[Object.keys(netviz.network.selectionHandler.hoverObj.edges)[0]];
                }
                else {
                    hoveredEdge = undefined;
                }

                // ignore auto-highlighted edge(s) on node hover
                if (hoveredNode != undefined && hoveredEdge != undefined)
                    hoveredEdge = undefined;

                if (hoveredNode != undefined && hoveredEdge == undefined) {
                    return {
                        callback: function(key, options) {
                            if (key == "delete") {
                                netviz.nodes.remove(hoveredNode);
                            }
                            else if (key == "expand") {
                                expandNode(hoveredNode.id);
                                // vex.dialog.alert("Not yet implemented.");
                            }
                            else if (key == "fix") {
                                netviz.nodes.update({id: hoveredNode.id, fixed: true});
                            }
                            else if (key == "release") {
                                netviz.nodes.update({id: hoveredNode.id, fixed: false});
                            }
                            else if (key == "info") {
                                vex.dialog.alert({unsafeMessage: formatNodeInfoVex(hoveredNode.id)});
                            }
                        },
                        items: netviz.nodes.get(hoveredNode.id).fixed ? nodeMenuRelease : nodeMenuFix
                    };
                }
                else if (hoveredNode == undefined && hoveredEdge != undefined) {
                    return {
                        callback: function(key, options) {
                            if (key == "delete") {
                                netviz.edges.remove(hoveredEdge);
                            }
                            else if (key == "info") {
                                vex.dialog.alert({unsafeMessage: formatEdgeInfoVex(hoveredEdge.id)});
                            }
                        },
                        items: edgeMenu
                    };
                }
                else {
                    if (netviz.isFrozen) {
                        canvasMenu.freeze.name = "Release positions";
                        return {
                            callback: function(key, options) {
                                if (key == "freeze") {
                                    netviz.isFrozen = false;
                                    freezeNodes(netviz.isFrozen);
                                }
                            },
                            items: canvasMenu
                        };
                    }
                    else {
                        canvasMenu.freeze.name = "Freeze positions";
                        return {
                            callback: function(key, options) {
                                if (key == "freeze") {
                                    netviz.isFrozen = true;
                                    freezeNodes(netviz.isFrozen);
                                }
                            },
                            items: canvasMenu
                        };
                    }
                }
            }
        });

}

function format_cell(s){
    s = s.toString();
    s = s.trim();
    s = s.replace('\n', '');
    if (s[0]!='"' && s.slice(-1)!='"' && s.search(',')!=-1){
        s = '"' + s + '"';
    }
    return s;
}

function export_nodes() {
    if(netviz.nodes==undefined) {
        vex.dialog.alert('No nodes to export! You need to do a search first.');
        return;
    }

    var header = ['id', 'label','type','description','synonyms','evidence sentence','external links','reaction type', 'functional_cluster_id'];

    SPECIES.forEach(function(sp){
        header.push('{}_homologues'.format(sp))
    })

    var data = [header];
    netviz.nodes.forEach(function(node, id){
        var line = new Array;

        ['id', 'label','type','description','synonyms','evidence_sentence', 'external_links','reaction_type', 'functional_cluster_id'].forEach(function(aname){
            let atr = node[aname];
            if (atr != undefined)
                line.push(format_cell(atr));
            else
                line.push('');
        })
        SPECIES.forEach(function(sp){
            let atr = node['_homologues'][sp];
            if (atr != undefined)
                line.push(format_cell(atr));
            else
                line.push('');
        })
        console.log(line)
        data.push(line);
    })

    var datalines = new Array;
    data.forEach(function(line_elements){
        datalines.push(line_elements.join(','));
    })
    var csv = datalines.join('\n')

    var blob = new Blob([csv], {type: "text/csv;charset=utf-8"});
    saveAs(blob, "nodes.csv");
}

function export_reactions() {
    if(netviz.nodes==undefined) {
        vex.dialog.alert('No reactions to export! You need to do a search first.');
        return;
    }

    var header = ['reaction_id'];

    var data = [header];
    netviz.nodes.forEach(function(node, id){
        if (("reaction_id" in node) && (node.reaction_id !=='')){
            data.push(node.reaction_id);
        }
    })

    var txt = data.join('\n')

    var blob = new Blob([txt], {type: "text/txt;charset=utf-8"});
    saveAs(blob, "reaction_ids.txt");
}


function export_edges(){
    if(netviz.edges==undefined) {
        vex.dialog.alert('No edges to export! You need to do a search first.');
        return;
    }


    var data = [['from','to','label']];
    netviz.edges.forEach(function(edge, id){
        var line = new Array;

        ['from','to','label'].forEach(function(aname){
            let atr = edge[aname];
            if (atr != undefined)
                line.push(format_cell(atr));
            else
                line.push('');
        })

        data.push(line);
    })

    var datalines = new Array;
    data.forEach(function(line_elements){
        datalines.push(line_elements.join(','));
    })
    var csv = datalines.join('\n');

    var blob = new Blob([csv], {type: "text/csv;charset=utf-8"});
    saveAs(blob, "edges.csv");
}


function export_png(){
    if(netviz.nodes==undefined) {
        vex.dialog.alert('No image to export! You need to do a search first.');
        return;
    }

    const ctx = netviz.network.canvas.getContext()
    const dataURL = ctx.canvas.toDataURL('image/png');

    saveAs(dataURL, "network.png");

}
