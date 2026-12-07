# Forma · Portfólio

**Diagnóstico e preparação de malhas para impressão 3D**

O Forma é um projeto de Danilo Ferreira sobre reconstrução e preparação de objetos 3D. Este recorte público mostra a parte que gera um relevo sintético, inspeciona a malha e prepara um STL. Não precisa de GPU, conta externa nem dados de pesquisa.

![Prévia do STL: relevo a partir de um mapa de alturas sintético](assets/previa.png)

## O que o código faz

- Gera uma malha fechada a partir de um mapa de alturas sintético.
- Mede dimensões e identifica triângulos degenerados, bordas abertas e arestas não manifold.
- Aplica reparos e compara o diagnóstico antes e depois.
- Inclui módulos para calibrar a escala a partir de uma medida de referência e conferir se o modelo cabe no volume de uma Ender 3 V3 SE.

## Rode a demonstração

Com Node.js 22 ou superior:

```bash
npm ci
npm test
npm run demo
```

Abra `demo-output/forma-demo.stl` no seu fatiador ou visualizador 3D. O arquivo `demo-output/diagnostico.json` mostra as verificações. Veja também um [diagnóstico de exemplo](examples/diagnostico.json). Passar na análise da malha não garante que a peça seja imprimível sem ajustes de material, orientação ou suportes.

## O que ficou de fora

Esta versão não inclui a reconstrução por redes neurais, os pesos dos modelos, dados ou registros experimentais, nem o histórico do repositório privado. O relevo sintético da demonstração não é reconstrução de um objeto real a partir de uma foto.

**Tecnologias:** TypeScript, Three.js e Vitest.
