return ($('Screen, Build Workbook & Email').first().json.historyRows || []).map(r => ({ json: r }));
