// Excel files in the same two layouts run.py writes.
(function (root) {
  const P = "0.00%", N = "0.00", I = "0", T = "0.0", M = "#,##0";
  // [header, field, number format, width]
  const DASH = [
    ["Rank", "#", I, 7], ["Name", "name", null, 45.55], ["Symbol", "nse", null, 17.55], ["Size", "size", null, 9.5],
    ["CMP", "cmp", N, 10], ["% From 200 DMA", "dma", P, 16.89], ["% from ATH", "ath", P, 12.55],
    ["% from 1M", "p1M", P, 11.66], ["% from 3M", "p3M", P, 11.66], ["% from 6M", "p6M", P, 11.66],
    ["% from 9M", "p9M", P, 11.66], ["% from 12M", "p12M", P, 12.66], ["% from 24M", "p24M", P, 12.66],
    ["1M STD DEV", "sd1M", P, 12.78], ["3M STD DEV", "sd3M", P, 12.78], ["6M STD DEV", "sd6M", P, 12.78],
    ["9M STD DEV", "sd9M", P, 12.78], ["12M STD DEV", "sd12M", P, 13.78],
    ...["1M", "3M", "6M", "9M", "12M"].flatMap(w => [[w + " Sharpe", "sh" + w, N, 12.66], [w + " Z-Score", "z" + w, N, 13.22]]),
    ["Weighted 1/3/6/9/12M Z-Score", "z", N, 28], ["Weighted Z-Score Rank", "zr", I, 22],
    ["Median T/O", "mto", T, 12.33], ["Bottom 10% T/O", "bto", T, 16.22], ["MKT CAP", "mc", M, 11], ["Industry", "ind", null, 28.89],
  ];
  const MOM = [
    ["Rank", "#", I, 7], ["Name", "name", null, 45.55], ["Symbol", "nse", null, 17.55], ["Size", "size", null, 9.5], ["CMP", "cmp", N, 10],
    ["% from 1M", "p1M", P, 11.66], ["1M Rank", "r1M", I, 9], ["% from 3M", "p3M", P, 11.66], ["3M Rank", "r3M", I, 9],
    ["% from 6M", "p6M", P, 11.66], ["6M Rank", "r6M", I, 9], ["% from 9M", "p9M", P, 11.66], ["% from 12M", "p12M", P, 11.66],
    ["12M Rank", "r12M", I, 9], ["% from 24M", "p24M", P, 11.66], ["STD DEV", "sd12M", P, 10], ["Sharpe", "sh12M", N, 9],
    ["Sharpe Rank", "sr", I, 12], ["Sortino Rank", "sor_r", I, 12], ["GPR", "gpr", N, 7], ["Up/Down Days", "ud", N, 13],
    ["Sortino", "sor", N, 9], ["-ve STD DEV", "nsd", P, 12], ["MKT CAP", "mc", M, 11], ["Median T/O", "mto", T, 12], ["Industry", "ind", null, 28.89],
  ];
  const TINT = { LargeCap: "FFDDEBF7", MidCap: "FFE2EFDA", SmallCap: "FFFFF2CC", MicroCap: "FFFCE4D6" };
  const fill = argb => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

  function sheet(wb, title, cols, rows) {
    const ws = wb.addWorksheet(title.slice(0, 31), { views: [{ state: "frozen", xSplit: 3, ySplit: 1 }] });
    ws.columns = cols.map(c => ({ header: c[0], width: c[3], style: c[2] ? { numFmt: c[2] } : {} }));
    ws.getRow(1).eachCell(c => {
      c.numFmt = "General"; c.fill = fill("FF1F497D");
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.alignment = { horizontal: "left", vertical: "middle" };
    });
    rows.forEach((r, i) => {
      const row = ws.addRow(cols.map(c => c[1] === "#" ? i + 1 : c[1] === "nse" ? "NSE:" + r.sym : r[c[1]] ?? null));
      if (i < 20) for (let c = 1; c <= 4; c++) row.getCell(c).fill = fill(TINT[r.size]);
      if (cols === DASH) {
        if (r.dma != null && r.dma < 0) row.getCell(6).fill = fill("FFFFC7CE");
        if (r.ath != null && r.ath < -0.25) row.getCell(7).fill = fill("FFFFC7CE");
      }
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: cols.length } };
  }

  function workbook(ExcelJS, rows) {
    const wb = new ExcelJS.Workbook();
    sheet(wb, "Sharpe Dash", DASH, Calc.ordered(rows, "zr"));
    sheet(wb, "Momentum Ranking", MOM, Calc.ordered(rows, "sr"));
    return wb;
  }
  root.Excel = { workbook };
})(typeof window === "undefined" ? globalThis : window);
