# Source downloads

Taxonomy sources that cannot be fetched by a script are kept here unchanged.

- `esco-v1.2.1-en-csv.zip`: ESCO classification v1.2.1, English, CSV, from
  https://esco.ec.europa.eu/en/use-esco/download (the portal sends the link by email).
  This service uses the ESCO classification of the European Commission.
- `onet-esco-crosswalk-2022-09.csv.gz`: the official ESCO–O*NET occupation crosswalk (version 1, September 2022), gzipped, from
  https://esco.ec.europa.eu/system/files/2023-08/ONET_%28Occupations%29_0_updated.csv.
  Kept here because the site sometimes refuses automated downloads from the build machine.
- `opm-series-soc-2022.csv`: the United States federal occupational series (OPM) with the
  2018 SOC code of each, from the EEOC's "Federal Sector Occupation Cross-Classification
  Table" (revised February 2022),
  https://www.eeoc.gov/federal-sector/management-directive/eeoc-federal-sector-occupation-cross-classification-table
  Copied from the table on that page (public information of the United States
  government); the job group columns are left out. Used to find the occupation of a
  USAJOBS announcement from its series.
