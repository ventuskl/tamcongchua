export const STORES_TCC = [
  {
    "code": "12176",
    "name": "ĐMS_QNG_BSO - Bình Hiệp",
    "channel": "DMS",
    "cluster": "Cụm 1752",
    "managerId": "65228"
  },
  {
    "code": "1752",
    "name": "ĐMM_QNG_BSO - 484 Phạm Văn Đồng",
    "channel": "DMX",
    "cluster": "Cụm 1752",
    "managerId": "65228"
  },
  {
    "code": "3007",
    "name": "ĐMM_QNG_QNG - 396 Nguyễn Văn Linh",
    "channel": "DMX",
    "cluster": "Cụm 3007",
    "managerId": "22000"
  },
  {
    "code": "9904",
    "name": "ĐMS_QNG_STI - Quốc lộ 24B",
    "channel": "DMS",
    "cluster": "Cụm 3007",
    "managerId": "22000"
  },
  {
    "code": "311",
    "name": "TGD_QNG_DPH - 600 Nguyễn Nghiêm",
    "channel": "TGDD",
    "cluster": "Cụm 131",
    "managerId": "28343"
  },
  {
    "code": "12947",
    "name": "ĐMS_QNG_KCU - Phổ Cường",
    "channel": "DMS",
    "cluster": "Cụm 131",
    "managerId": "28343"
  }
];

export function findClusterByManager(managerCode) {
  const code = String(managerCode || '').trim().toLowerCase();
  if (!code) return null;
  const matched = STORES_TCC.filter(s => s.managerId.toLowerCase() === code);
  if (!matched.length) return null;
  const clusters = [...new Set(matched.map(s => s.cluster))].join(', ');
  return {
    managerId: matched[0].managerId,
    cluster: clusters,
    role: 'manager',
    stores: matched
  };
}
