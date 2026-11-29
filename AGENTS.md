# Health Track development guide
## Scope
Build the React viewer in solution2_workforce_strain/ui. Treat the four official outputs as read-only inputs. Preserve exported names, ranks, scores, flags, years and both benchmark classifications. Render peer-relative components with their units and survey period.
## Implementation
Use small function components, descriptive names, two-space indentation and scoped state. Put CSV parsing and validation outside rendering. Extract shared behavior only when it removes duplication. Comment on decisions whose reasons are unclear. Render CSV text as React text. Reject malformed numbers, missing headers and duplicate keys. Handle loading, missing files and empty filtered views explicitly.
## Interaction
Use the supplied visual reference for layout, spacing, chart hierarchy and blue accents. Provide labelled controls, keyboard focus, mobile reflow, readable contrast and text equivalents for charts. Keep navigation tied to real dashboard features.
## Checks and Git
After each section run its focused checks. Before handoff run the full test suite and production build, verify both ranking extremes, a region's annual factors, model rows and benchmark changes against the supplied CSVs. Use small commits with clear messages. Review the staged diff. Keep dependency folders, generated builds, logs, local configuration and temporary checks out of Git.
