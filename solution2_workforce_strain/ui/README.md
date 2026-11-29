# Health Track dashboard
From this directory, use Node 22.13+ and run npm install, npm test, and npm run dev. Run npm run build for a static deployment. The production site is generated in dist.
## Data
The four approved exports are shipped in public/data. Replace the files with exports using the same names and columns to refresh the viewer. Region rankings use the multi-year average. Region detail shows annual scores and latest-year factors; staffing comes from the previous Q4 survey. The spending view reads precomputed global and income-peer labels directly. Global median lines require numeric thresholds from the analysis team.
## Checks
The tests cover CSV handling, expected source records, classifications, and rendered views against the official dataset. Data is synthetic.
