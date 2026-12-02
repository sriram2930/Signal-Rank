/* Browser scorer for the exported Spark GBT champion (data/model.json).
   Each tree node: {f, op:'le'|'in', v, l, r} or leaf {p}. 'le' -> x<=v goes left; 'in' -> x in set goes left.
   Spark GBTClassifier: P(y=1) = 1 / (1 + exp(-2 * sum(w_i * tree_i(x)))). */
(function (g) {
  function walk(n, x) {
    while (n.p === undefined) {
      const val = x[n.f];
      const left = n.op === 'le' ? val <= n.v : n.v.indexOf(val) !== -1;
      n = left ? n.l : n.r;
    }
    return n.p;
  }
  const GBT = {
    model: null,
    init(m) { this.model = m; this.idx = {}; m.features.forEach((f, i) => (this.idx[f] = i)); return this; },
    margin(x) {
      const { trees, weights } = this.model;
      let s = 0;
      for (let i = 0; i < trees.length; i++) s += weights[i] * walk(trees[i], x);
      return s;
    },
    score(x) { return 1 / (1 + Math.exp(-2 * this.margin(x))); },
    catIndex(kind, value) {
      const i = this.model.categories[kind].indexOf(value);
      return i < 0 ? this.model.categories[kind].indexOf('OTHER') : i;
    },
  };
  g.GBT = GBT;
})(window);
