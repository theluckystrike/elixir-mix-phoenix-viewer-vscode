'use strict';
module.exports = {
  prefix: 'zovoElixirview',
  triesKey: 'zovoElixirview.proTrial',
  slot: '#protools',
  tools: [
    { id: 'auditElixirConfig', title: 'Audit Elixir & Phoenix security', command: 'zovoElixirview.auditElixirConfig' },
    { id: 'diffElixirConfigs', title: 'Compare two Elixir configs', command: 'zovoElixirview.diffElixirConfigs' },
    { id: 'exportElixirInventory', title: 'Export Elixir config inventory', command: 'zovoElixirview.exportElixirInventory' },
  ],
};
