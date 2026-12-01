/* 题干与解析为受信任的 HTML + LaTeX。行内 \(...\)，独立公式 \[...\]。
   用 String.raw 保留反斜杠。只收录有权公开的内容。 */
globalThis.studyPaperCatalog = [
 {id:'calculus',title:'数学分析',description:'历年试卷 · 计算题与证明题',papers:[
  {id:'demo-1',title:'数学分析 · 演示卷一',category:'演示试卷',year:'演示',note:'原创功能测试题，非学校真题',pdfs:{questions:'platform/pdfs/calculus-demo-1-questions.pdf',solutions:'platform/pdfs/calculus-demo-1-solutions.pdf'},questions:[
   {id:'q1',points:10,topic:'函数极限',stem:String.raw`<p>计算极限：</p>\[\lim_{x\to0}\frac{x-\sin x}{x^3}.\]`,solution:String.raw`<p>由泰勒公式，</p>\[\sin x=x-\frac{x^3}{6}+o(x^3).\]<p>代入并约去三次项，所求极限为 \(\frac16\)。</p>`},
   {id:'q2',points:10,topic:'定积分',stem:String.raw`<p>计算定积分：</p>\[\int_0^1 xe^x\,\mathrm{d}x.\]`,solution:String.raw`<p>使用分部积分公式：</p>\[\int_0^1 xe^x\,\mathrm{d}x=\left[(x-1)e^x\right]_0^1=1.\]`}
  ]},
  {id:'demo-2',title:'数学分析 · 演示卷二',category:'演示试卷',year:'演示',note:'原创功能测试题，非学校真题',pdfs:{questions:'platform/pdfs/calculus-demo-2-questions.pdf',solutions:'platform/pdfs/calculus-demo-2-solutions.pdf'},questions:[
   {id:'q1',points:10,topic:'数项级数',stem:String.raw`<p>判断下列级数是否收敛，若收敛，求其和：</p>\[\sum_{n=1}^{\infty}\frac{1}{n(n+1)}.\]`,solution:String.raw`<p>将通项拆成相邻两项之差，部分和为</p>\[S_N=1-\frac{1}{N+1}.\]<p>令 \(N\to\infty\)，得到级数收敛，和为 1。</p>`},
   {id:'q2',points:10,topic:'函数连续性',stem:String.raw`<p>讨论函数在原点处的连续性：</p>\[f(x)=\begin{cases}x\sin\left(\frac1x\right),&amp;x\ne0,\\0,&amp;x=0.\end{cases}\]`,solution:String.raw`<p>当 \(x\ne0\) 时，利用正弦函数的有界性，得到</p>\[|f(x)|\le |x|.\]<p>由夹逼定理，函数在原点的极限为零，与函数值相等，因此在原点连续。</p>`}
  ]}
 ]},
 {id:'algebra',title:'高等代数',description:'历年试卷 · 矩阵与线性空间',papers:[]},
 {id:'physics',title:'大学物理',description:'历年试卷 · 计算与综合题',papers:[]}
];
