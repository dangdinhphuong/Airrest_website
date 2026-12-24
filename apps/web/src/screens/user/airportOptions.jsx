import React from 'react';

const option = (a) => <option key={a.iata} value={a.iata}>{a.name} ({a.iata})</option>;

// Danh sách sân bay chia hai nhóm quốc tế / nội địa (theo cờ `international` của /api/v1/airports). Chưa tải được thì có Nội Bài.
export default function airportOptions(airports) {
  if (!airports.length) return <option value="HAN">Nội Bài (HAN)</option>;
  return [['Sân bay quốc tế', true], ['Sân bay nội địa', false]].map(([label, intl]) => (
    <optgroup key={label} label={label}>{airports.filter((a) => !!a.international === intl).map(option)}</optgroup>
  ));
}
