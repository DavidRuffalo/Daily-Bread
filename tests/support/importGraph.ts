// Follows value imports from a set of files and reports any path that reaches
// the database client or the API connection.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

// Pure modules inside lib/api that anything may import.
const pureApi = ['lib/api/types.ts', 'lib/api/errors.ts']

function valueImports(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const found: string[] = []
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      found.push((node.moduleSpecifier as ts.StringLiteral).text)
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier) {
      found.push((node.moduleSpecifier as ts.StringLiteral).text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
        && ts.isStringLiteralLike(node.arguments[0])) {
      found.push(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function resolveFile(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier)
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]
    .find((path) => existsSync(path) && statSync(path).isFile())
}

export function pathsToDatabase(sourceDirectory: string, entries: string[]): string[] {
  const name = (file: string) => relative(sourceDirectory, file).split(sep).join('/')
  const found: string[] = []
  const seen = new Set<string>()
  function walk(file: string, trail: string[]) {
    if (seen.has(file)) return
    seen.add(file)
    for (const specifier of valueImports(file)) {
      if (specifier.startsWith('@supabase/')) found.push([...trail, specifier].join(' -> '))
      if (!specifier.startsWith('.')) continue
      const target = resolveFile(file, specifier)
      if (!target || !/\.tsx?$/.test(target)) continue
      const path = name(target)
      if (path === 'lib/supabase.ts' || (path.startsWith('lib/api/') && !pureApi.includes(path))) {
        found.push([...trail, path].join(' -> '))
      } else {
        walk(target, [...trail, path])
      }
    }
  }
  for (const entry of entries) walk(entry, [name(entry)])
  return found
}
