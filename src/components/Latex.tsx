import React, { useMemo } from "react";
import { Text, View } from "react-native";
import { Node, parseLatex, latexToUnicode } from "./latex-core";

/**
 * Rendu LaTeX NATIF (sans WebView, sans KaTeX). Le parsing est dans
 * `latex-core.ts` (pur, testable) ; ici on compose la mise en page avec des
 * <Text> imbriques et react-native-svg n'est pas requis : les fractions sont
 * tracees avec une bordure, la racine avec le caractere U+221A.
 */

export { latexToUnicode };

export function Latex({ tex, color, fontSize = 15 }: { tex: string; color: string; fontSize?: number }) {
  const nodes = useMemo(() => parseLatex(tex), [tex]);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
      <NodeSeq nodes={nodes} color={color} fontSize={fontSize} />
    </View>
  );
}

function NodeSeq({ nodes, color, fontSize }: { nodes: Node[]; color: string; fontSize: number }) {
  return (
    <>
      {nodes.map((n, i) => (
        <NodeView key={i} node={n} color={color} fontSize={fontSize} />
      ))}
    </>
  );
}

function isVar(s: string): boolean {
  return /^[a-zA-Z]$/.test(s);
}

function NodeView({ node, color, fontSize }: { node: Node; color: string; fontSize: number }) {
  if (node.k === "text") {
    return (
      <Text style={{ color, fontSize, fontStyle: isVar(node.v) ? "italic" : "normal" }}>{node.v}</Text>
    );
  }
  if (node.k === "sym") {
    return <Text style={{ color, fontSize }}>{node.v}</Text>;
  }
  if (node.k === "group") {
    return <NodeSeq nodes={node.body} color={color} fontSize={fontSize} />;
  }
  if (node.k === "script") {
    const small = fontSize * 0.68;
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <NodeSeq nodes={node.base} color={color} fontSize={fontSize} />
        <View style={{ flexDirection: "column", marginLeft: 1 }}>
          {node.sup ? (
            <View style={{ marginTop: -fontSize * 0.35 }}>
              <NodeSeq nodes={node.sup} color={color} fontSize={small} />
            </View>
          ) : null}
          {node.sub ? (
            <View style={{ marginTop: node.sup ? -fontSize * 0.17 : fontSize * 0.15 }}>
              <NodeSeq nodes={node.sub} color={color} fontSize={small} />
            </View>
          ) : null}
        </View>
      </View>
    );
  }
  if (node.k === "frac") {
    return (
      <View style={{ alignItems: "center", marginHorizontal: 2 }}>
        <View style={{ paddingHorizontal: 2 }}>
          <NodeSeq nodes={node.num} color={color} fontSize={fontSize} />
        </View>
        <View style={{ height: 1, alignSelf: "stretch", backgroundColor: color, marginVertical: 1 }} />
        <View style={{ paddingHorizontal: 2 }}>
          <NodeSeq nodes={node.den} color={color} fontSize={fontSize} />
        </View>
      </View>
    );
  }
  if (node.k === "sqrt") {
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <Text style={{ color, fontSize: fontSize * 1.15, marginRight: 1 }}>{"\u221A"}</Text>
        <View style={{ borderTopWidth: 1, borderColor: color, paddingTop: 1, paddingHorizontal: 1 }}>
          <NodeSeq nodes={node.body} color={color} fontSize={fontSize} />
        </View>
      </View>
    );
  }
  return null;
}
