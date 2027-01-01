import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

const routerPath = resolve("apps/web/src/app/router/HoomaRouter.tsx");
const program = ts.createProgram([routerPath], {
  jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
  baseUrl: process.cwd(),
  paths: {
    "@hooma/frontend": ["packages/frontend/src/index.ts"],
    "@hooma/frontend/*": ["packages/frontend/src/*"],
    "@hooma/ui": ["packages/ui/src/index.tsx"],
  },
});
const checker = program.getTypeChecker();
const router = program.getSourceFile(routerPath)!;
const visited = new Set<ts.Node>();
const owners = new Set<string>();

function attribute(open: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return open.attributes.properties.find(
    (entry): entry is ts.JsxAttribute => ts.isJsxAttribute(entry) && entry.name.getText() === name,
  );
}

function declarationOf(symbol: ts.Symbol | undefined): ts.Declaration | undefined {
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  return symbol?.valueDeclaration ?? symbol?.declarations?.[0];
}

function resolveDeclaration(node: ts.Node): ts.Declaration | undefined {
  return declarationOf(checker.getSymbolAtLocation(node));
}

function inspectDeclaration(declaration: ts.Declaration): void {
  if (visited.has(declaration)) return;
  visited.add(declaration);
  if (ts.isFunctionDeclaration(declaration) && declaration.body) {
    let renders = 0;
    function returns(node: ts.Node): void {
      if (node !== declaration && ts.isFunctionLike(node)) return;
      if (ts.isReturnStatement(node) && node.expression) {
        const expression = node.expression;
        if (containsPresentation(expression)) {
          renders++;
          inspectExpression(expression);
        }
        return;
      }
      ts.forEachChild(node, returns);
    }
    returns(declaration);
    assert.ok(renders, `No presentation traced for ${declaration.name?.text}`);
    return;
  }
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    // Lazy route entries resolve the actual imported source rather than a stale route list.
    const imports: ts.StringLiteral[] = [];
    const renderedExports: ts.PropertyAccessExpression[] = [];
    function discover(node: ts.Node): void {
      if (
        ts.isPropertyAssignment(node) &&
        node.name.getText() === "default" &&
        ts.isPropertyAccessExpression(node.initializer)
      ) {
        renderedExports.push(node.initializer);
      }
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const argument = node.arguments[0];
        if (argument && ts.isStringLiteral(argument)) imports.push(argument);
      }
      ts.forEachChild(node, discover);
    }
    discover(declaration.initializer);
    if (imports.length) {
      for (const specifier of imports) {
        // Ask the same checker that resolves ordinary imports. This follows workspace
        // package exports' source/type condition as well as normal relative imports.
        const module = checker.getSymbolAtLocation(specifier);
        const source = module?.declarations?.find(ts.isSourceFile);
        assert.ok(
          module && source && !source.isDeclarationFile,
          `Missing lazy implementation ${specifier.text}`,
        );
      }
      // Resolve the actual selected re-export, not the first matching name in a
      // companion module that may only be loaded for its styles.
      // Resolve the actual selected re-export, not the first matching name in
      // a companion module that may only be loaded for its styles.
      assert.equal(renderedExports.length, 1, "Lazy entry must identify one rendered export");
      const exported = resolveDeclaration(renderedExports[0].name);
      assert.ok(
        exported && ts.isFunctionDeclaration(exported) && exported.body,
        `Lazy entry must resolve to a render function: ${renderedExports[0].getText()}`,
      );
      inspectDeclaration(exported);
    } else inspectExpression(declaration.initializer);
    return;
  }
  assert.fail(`Untraced presentation declaration ${declaration.getText().slice(0, 100)}`);
}

function containsPresentation(node: ts.Node): boolean {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node))
    return true;
  return ts.forEachChild(node, containsPresentation) ?? false;
}

function assertNoNestedLane(node: ts.Node, seen = new Set<ts.Node>()): void {
  if (seen.has(node)) return;
  seen.add(node);
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
    const open = ts.isJsxElement(node) ? node.openingElement : node;
    const className = attribute(open, "className")?.initializer;
    assert.ok(
      !(className && ts.isStringLiteral(className) && /^hooma-lane--/.test(className.text)),
      `Nested lane would apply the global inset twice: ${node.getSourceFile().fileName}:${node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
    );
    if (/^[A-Z]/.test(open.tagName.getText())) {
      const declaration = resolveDeclaration(open.tagName);
      if (declaration && declaration.getSourceFile().fileName.includes("/src/"))
        assertNoNestedLane(declaration, seen);
    }
  }
  ts.forEachChild(node, (child) => assertNoNestedLane(child, seen));
}

function inspectExpression(node: ts.Node): void {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
    const open = ts.isJsxElement(node) ? node.openingElement : node;
    const tag = open.tagName.getText();
    const className = attribute(open, "className")?.initializer;
    const lane =
      className && ts.isStringLiteral(className)
        ? className.text.match(/(?:^|\s)hooma-lane--(media|nav|content|bleed)(?:\s|$)/)?.[1]
        : undefined;
    if (lane) {
      assert.equal(tag, "div", "Lane padding belongs to a neutral outer wrapper");
      assert.ok(
        ts.isJsxElement(node) &&
          node.children.some((child) => !ts.isJsxText(child) || child.text.trim()),
      );
      owners.add(lane);
      if (ts.isJsxElement(node)) for (const child of node.children) assertNoNestedLane(child);
      return;
    }
    if (tag === "Navigate" || tag === "style") return;
    // Suspense is a transparent React boundary. Trace its rendered children so lazy
    // routed panels still participate in lane ownership without treating React's
    // built-in wrapper as an app-owned presentation component.
    // PlayFlowBoundary is the same boundary with the full-screen flow as its loading state.
    if (tag === "Suspense" || tag === "PlayFlowBoundary") {
      assert.ok(ts.isJsxElement(node), "A boundary must contain a traced presentation");
      for (const child of node.children) {
        if (!ts.isJsxText(child) || child.text.trim()) inspectExpression(child);
      }
      return;
    }
    // React context providers do not render a DOM wrapper. Recognize the actual React
    // Context.Provider declaration and trace its children rather than skipping them.
    if (ts.isPropertyAccessExpression(open.tagName) && open.tagName.name.text === "Provider") {
      const declaration = resolveDeclaration(open.tagName);
      if (
        declaration &&
        ts.isPropertySignature(declaration) &&
        ts.isInterfaceDeclaration(declaration.parent) &&
        declaration.parent.name.text === "Context" &&
        declaration.getSourceFile().isDeclarationFile &&
        /\/node_modules\/@types\/react\//.test(declaration.getSourceFile().fileName)
      ) {
        assert.ok(ts.isJsxElement(node), "A context provider must contain traced children");
        for (const child of node.children) {
          if (!ts.isJsxText(child) || child.text.trim()) inspectExpression(child);
        }
        return;
      }
    }
    // A native modal owns its top-layer geometry, not the background page's lane.
    // Require a real dialog ref and showModal call; still reject nested global lanes.
    if (tag === "dialog" && attribute(open, "ref")) {
      const owner = node.getSourceFile();
      assert.match(owner.text, /\.showModal\(/, "A routed dialog must open as a native modal");
      assert.ok(ts.isJsxElement(node), "A modal must contain presentation");
      for (const child of node.children) assertNoNestedLane(child);
      return;
    }
    // A page with its own nested addresses: a layout Route owns the lanes and its Outlet is where the
    // Routes inside it appear, so those must not bring a lane of their own.
    if (tag === "Outlet") return;
    if (tag === "Routes") {
      assert.ok(ts.isJsxElement(node), "Routes must contain its Route elements");
      for (const child of node.children) if (!ts.isJsxText(child)) inspectExpression(child);
      return;
    }
    if (tag === "Route") {
      const element = attribute(open, "element")?.initializer;
      assert.ok(element && ts.isJsxExpression(element) && element.expression, "Route element");
      inspectExpression(element.expression);
      if (ts.isJsxElement(node)) for (const child of node.children) assertNoNestedLane(child);
      return;
    }
    if (/^[A-Z]/.test(tag)) {
      const declaration = resolveDeclaration(open.tagName);
      assert.ok(declaration, `Unresolved top-level component ${tag}`);
      inspectDeclaration(declaration);
      return;
    }
    // Router-owned loading/auth states stay read-only and use explicit shared status outer geometry.
    if (
      node.getSourceFile() === router &&
      tag === "p" &&
      className &&
      ts.isStringLiteral(className) &&
      className.text === "status"
    ) {
      const css = readFileSync("apps/web/src/styles.css", "utf8");
      assert.match(css, /\.foundation-shell > \.shell-content > \.status/);
      assert.match(css, /margin-left:\s*max\(\s*var\(--hooma-ui-lane-content-inline\)/);
      owners.add("content");
      return;
    }
    assert.ok(ts.isJsxElement(node), `Unowned top-level ${tag}`);
    const children = node.children.filter((child) => !ts.isJsxText(child) || child.text.trim());
    assert.ok(children.length, `Unowned empty top-level ${tag}`);
    for (const child of children) {
      assert.ok(
        !ts.isJsxText(child),
        `Unowned top-level copy in ${tag}: ${node.getSourceFile().fileName}`,
      );
      inspectExpression(child);
    }
    return;
  }
  if (ts.isIdentifier(node)) {
    const declaration = resolveDeclaration(node);
    if (
      declaration &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer &&
      containsPresentation(declaration.initializer)
    )
      inspectDeclaration(declaration);
    return;
  }
  ts.forEachChild(node, inspectExpression);
}

test("current router presentation graph owns normal and alternate top-level states through global lanes", () => {
  const routes: ts.JsxSelfClosingElement[] = [];
  function census(node: ts.Node): void {
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText() === "Route" &&
      attribute(node, "path")
    )
      routes.push(node);
    ts.forEachChild(node, census);
  }
  census(router);
  assert.ok(routes.length > 0);
  for (const route of routes) {
    const element = attribute(route, "element")?.initializer;
    assert.ok(element, `Missing route element: ${route.getText()}`);
    inspectExpression(element);
  }
  assert.ok(owners.has("media"));
  assert.ok(owners.has("nav"));
  assert.ok(owners.has("content"));
  assert.ok(owners.has("bleed"), "The Play match page owns the one top-level BLEED region");
});

test("the Control Room keeps one content lane and a fluid root width", () => {
  const css = readFileSync("apps/web/src/admin/admin.css", "utf8");
  const shell = readFileSync("apps/web/src/admin/ControlRoomShell.tsx", "utf8");
  // Tools open as routed workspaces; there is no second, sticky in-page navigation bar.
  assert.match(shell, /className="hooma-lane--content admin-control-room-lane"/);
  assert.doesNotMatch(shell, /hooma-lane--nav/);
  assert.doesNotMatch(css, /width:\s*calc\(100vw - 64px\)/);
});

test("lane ownership preserves constrained hero layout and centered pagination", () => {
  const page = readFileSync("packages/frontend/src/teams/TeamsPage.tsx", "utf8");
  const css = readFileSync("packages/frontend/src/teams/teams.css", "utf8");
  assert.match(page, /className="hooma-lane--content teams-load-more-lane"/);
  assert.match(css, /\.teams-load-more-lane\s*\{\s*display:\s*grid;/);
  assert.equal(css.includes(".page-banner__body--teams"), false);
  assert.match(css, /\.teams-menu\s*\{/);
});
