# Third-Party Notices

[Русский](THIRD_PARTY_NOTICES.md) | English

The AICraft license is provided in [LICENSE](LICENSE). The following notices apply to bundled Zod, DSH runtime helpers, DSH-derived generated portions and the adapted OneC Dark palette.

## DeepSeek Harness

AICraft integrates with DeepSeek Harness and uses its Typert generator to produce Remote API files. DSH service implementations and UI assets remain external. The server bundle includes DSH Session, scope and value helpers; the client bundle includes Typert protocol helpers. The DeepSeek MIT notice is retained here for those portions and generated Remote files; this does not relicense AICraft.

MIT License

Copyright (c) 2026 DeepSeek

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Bundled Zod

The following notice applies to Zod code embedded in the client bundle.

MIT License

Copyright (c) 2025 Colin McDonnell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## OneC Dark

The appearance palette is adapted from [vscode-onec-theme, OneC Dark](https://github.com/ChernyakAI/vscode-onec-theme/blob/5865d63082365ed6048834caf3945b009747f054/themes/OneC-dark-color-theme.json), revision 5865d63082365ed6048834caf3945b009747f054.

MIT License

Copyright (c) 2026 Andrei Chernyak

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## EDT-MCP

[The skills directory](skills/README.md) contains adapted Markdown skills and common rules from [EDT-MCP v2.26.1](https://github.com/DitriXNew/EDT-MCP/tree/bc4cbe3b459ae2e12b6f110d68d6ffbfcc69de22/agent/skills). The source directory records the modifications and date. The package includes the complete GNU Affero General Public License, version 3. [EDT-MCP license](skills/edt-mcp/EDT-MCP-LICENSE)

## Vanessa Automation

Copyright (c) 2018, Pautov Leonid.

Two standalone AICraft skills are based on [Vanessa Automation 1.2.043.47 documents](https://github.com/Pr-Mex/vanessa-automation/tree/e797b28dd1f773a939c7e2dadf60b8db4dc44d1e/docs/AI/examples/ЗапускаемПромптыВРучную) (commit `e797b28dd1f773a939c7e2dadf60b8db4dc44d1e`): `InstructionsResearch.md`, `InstructionsWriteScenario.md`, `Правила.MD`. AICraft adapted the instructions and working rules for DSH and included them in the two `SKILL.md` files. The kit is distributed under the [BSD-3-Clause license](skills/vanessa-automation/LICENSE).
