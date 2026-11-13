// Permanent-resident-population indicators do not describe research stations
// or military deployments. Governance/environment sources are checked normally.
export const nonResidentTerritories: Record<string, { url: string; name: string }> = {
  AQ: { name: 'Antarctic Treaty Secretariat', url: 'https://www.ats.aq/e/antarctictreaty.html' },
  BV: { name: 'Norwegian Polar Institute', url: 'https://www.npolar.no/en/themes/bouvetoya/' },
  GS: { name: 'Government of South Georgia and the South Sandwich Islands', url: 'https://gov.gs/' },
  HM: { name: 'Australian Antarctic Program', url: 'https://heardisland.antarctica.gov.au/' },
  IO: { name: 'UK Government · British Indian Ocean Territory', url: 'https://www.gov.uk/world/british-indian-ocean-territory/news' },
  TF: { name: 'Terres australes et antarctiques françaises', url: 'https://taaf.fr/' },
  UM: { name: 'US Department of the Interior · insular areas', url: 'https://www.doi.gov/oia/islands/pacific-remote-islands' },
}
