import base64
import unittest

import studio_plot


class StudioPlotTests(unittest.TestCase):
    def test_options_metadata(self):
        opts = studio_plot.get_plot_options()
        self.assertEqual(opts["engine"], "matplotlib")
        type_ids = {t["id"] for t in opts["chartTypes"]}
        self.assertTrue({"horizontal-bar", "grouped-bar", "multi-line", "candlestick", "donut", "heatmap", "dual-axis"}.issubset(type_ids))
        self.assertIn("mint-rose", opts["palettes"])
        self.assertIn("stock_movers", opts["samples"])

    def test_all_chart_types_render_transparent_png(self):
        cases = [
            {
                "type": "horizontal-bar",
                "title": "Sample Stock Moves",
                "suffix": "%",
                "signed": True,
                "dataText": "Company,Return\nHCLTech,6.42\nAsian Paints,-2.98\nTCS,4.89",
            },
            {
                "type": "bar",
                "title": "Column Bars",
                "dataText": "Quarter,Score\nQ1,12\nQ2,-4\nQ3,19",
            },
            {
                "type": "grouped-bar",
                "title": "Grouped Comparison",
                "dataText": "Quarter\tRetail\tAdvisory\nQ1\t42\t19\nQ2\t48\t23",
            },
            {
                "type": "stacked-bar",
                "title": "Stacked Mix",
                "data": [{"Q": "Q1", "A": 10, "B": 20}, {"Q": "Q2", "A": 15, "B": 25}],
            },
            {
                "type": "line",
                "dataText": "Day,Value\nMon,100\nTue,102.5\nWed,101.8\nThu,104.2",
            },
            {
                "type": "multi-line",
                "dataText": "Session,Index,Sector\nMon,100,100\nTue,101,103\nWed,102,106",
            },
            {
                "type": "area",
                "dataText": "Session,Level\nMon,50\nTue,55\nWed,58",
            },
            {
                "type": "dual-axis",
                "dataText": "Session,Price,BreadthPct\nMon,25000,45\nTue,25200,52\nWed,25400,68",
            },
            {
                "type": "candlestick",
                "dataText": "Day,Open,High,Low,Close\nMon,100,108,97,106\nTue,106,109,99,101",
            },
            {
                "type": "donut",
                "suffix": "%",
                "decimals": 0,
                "dataText": "Asset,Weight\nEquities,55\nDebt,30\nCash,15",
            },
            {
                "type": "heatmap",
                "dataText": "Sector,1D,1W,1M\nIT,4.5,6.2,9.1\nAuto,-1.2,0.5,3.4\nFMCG,-0.8,-1.5,1.2",
            },
            {
                "type": "histogram",
                "dataText": "Ticker,Return\nA,1.2\nB,-0.5\nC,2.1\nD,0.8\nE,-1.4\nF,1.9",
            },
            {
                "type": "scatter",
                "dataText": "Name,Volatility,Return\nAlpha,12,8\nBeta,18,14\nGamma,9,6",
            },
            {
                "type": "stacked-area",
                "interpolation": "monotone",
                "dataText": "Day,Equities,Bonds\nMon,60,40\nTue,64,36\nWed,68,32",
            },
            {
                "type": "waterfall",
                "signed": True,
                "suffix": "%",
                "dataText": "Step,Impact\nCore,4.2\nDrag,-1.1\nRally,2.3",
            },
            {
                "type": "lollipop",
                "signed": True,
                "suffix": "%",
                "dataText": "Sector,Move\nIT,1.74\nAuto,-0.76",
            },
            {
                "type": "candlestick",
                "dataText": "Day,Open,High,Low,Close,Volume\nMon,100,108,97,106,1200\nTue,106,109,99,101,950",
            },
            {
                "type": "area",
                "interpolation": "monotone",
                "gridStyle": "dashed",
                "referenceLine": {"value": 101.5, "label": "Prev Close"},
                "dataText": "Session,Index\nMON,100\n,101\nTUE,102.5\n,101.8\nFRI,104.2",
            },
        ]
        for case in cases:
            with self.subTest(chart_type=case["type"]):
                res = studio_plot.create_plot_layer(case)
                self.assertEqual(res["status"], "ok")
                layer = res["layer"]
                self.assertEqual(layer["type"], "image")
                self.assertTrue(layer["src"].startswith("data:image/png;base64,"))
                self.assertEqual(layer["plotSpec"]["engine"], "matplotlib")
                self.assertEqual(layer["plotSpec"]["type"], case["type"])
                raw_png = base64.b64decode(layer["src"].split(",", 1)[1])
                self.assertTrue(raw_png.startswith(b"\x89PNG\r\n\x1a\n"))

    def test_validation_rejects_bad_inputs(self):
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "horizontal-bar", "dataText": "label,value\nOnlyHeader"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "horizontal-bar", "dataText": "label,value\nA,not_a_number"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "candlestick", "dataText": "Day,Open,High,Low,Close\nMon,100,90,95,98"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "donut", "dataText": "A,B\nEq,-10\nDebt,20"})
        for bad_bins in (0, -2, 101):
            with self.assertRaises(studio_plot.PlotSpecError):
                studio_plot.render_plot({"type": "histogram", "bins": bad_bins, "dataText": "v\n1\n2\n3"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "bar", "w": 2400, "h": 2400, "dpi": 400, "dataText": "a,b\nx,1"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "bar", "transparent": False, "backgroundColor": "not_a_color", "dataText": "a,b\nx,1"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "bar", "dataText": '[{"a": NaN, "b": 1}]'})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "bar", "dataText": 'label,value\n"Unclosed,1'})

    def test_edge_cases_mathtext_scatter_bom_fractional_and_threads(self):
        from concurrent.futures import ThreadPoolExecutor

        # 1. '$' signs, prefix='$', zero labels, UTF-8 BOM, quoted multiline cell
        res = studio_plot.create_plot_layer({
            "type": "horizontal-bar",
            "title": "Price ($M) vs Cost ($M)",
            "prefix": "$",
            "source": "Internal ($)",
            "dataText": "\ufeffCategory,Amount\n0,1.25\n\"Line1\nLine2\",2.50",
        })
        self.assertEqual(res["layer"]["plotSpec"]["title"], "Price ($M) vs Cost ($M)")
        self.assertEqual(res["layer"]["plotSpec"]["dpi"], 300)

        # 2. Scatter with numeric x,y columns uses x as X-axis and preserves custom style
        scat = studio_plot.render_plot({
            "type": "scatter",
            "style": {"accent": "#224466"},
            "dataText": "x,y\n10,20\n50,80",
        })
        self.assertEqual(scat["valueColumns"], ["x", "y"])
        self.assertIsNone(scat["labelColumn"])
        self.assertEqual(scat["spec"]["style"]["accent"], "#224466")

        # 3. Fractional stacked bar all zeros succeeds cleanly
        frac = studio_plot.render_plot({
            "type": "stacked-bar",
            "dataText": "Q,A,B\nQ1,0,0\nQ2,0.02,0.04",
        })
        self.assertEqual(frac["status"], "ok")

        # 4. Concurrent renders remain thread-safe
        specs = [
            {"type": "bar", "title": f"Thread {i}", "dataText": "k,v\nA,1\nB,2"}
            for i in range(4)
        ]
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(studio_plot.create_plot_layer, specs))
        self.assertEqual(len(results), 4)
        self.assertTrue(all(r["status"] == "ok" for r in results))

    def test_market_data_connector_mocked_feeds(self):
        import io as _io
        import json as _json
        import studio_market_data as m

        class FakeResp(_io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *args): pass

        def fake_open(req, timeout=12):
            url = req.full_url
            sym = "%5ENSEI" if "%5ENSEI" in url else "OTHER"
            payload = {
                "chart": {
                    "result": [{
                        "meta": {"symbol": sym, "chartPreviousClose": 25648.5, "regularMarketPrice": 25715.0, "regularMarketTime": 1796373000, "marketState": "REGULAR"},
                        "timestamp": [1796269500, 1796355900, 1796359500],
                        "indicators": {"quote": [{"open": [25620, 25650, 25690], "high": [25660, 25720, 25740], "low": [25600, 25640, 25680], "close": [25648.5, 25700.0, 25715.0], "volume": [100, 200, 300]}]},
                    }]
                }
            }
            return FakeResp(_json.dumps(payload).encode("utf-8"))

        series = m.fetch_market_data({"preset": "nifty_5d_curve"}, opener=fake_open)
        self.assertEqual(series["recommendedType"], "area")
        self.assertEqual(len(series["rows"]), 3)
        self.assertIn("25648.50", series["dataText"])

        movers = m.fetch_market_data({"symbols": "^NSEI,^BSESN", "range": "1d", "mode": "movers"}, opener=fake_open)
        self.assertEqual(movers["recommendedType"], "horizontal-bar")
        self.assertTrue(movers["signed"])

        ohlc = m.fetch_market_data({"preset": "nifty_ohlc"}, opener=fake_open)
        self.assertEqual(ohlc["recommendedType"], "candlestick")
        self.assertIn("Volume", ohlc["headers"])

        with self.assertRaises(m.MarketDataError):
            m.fetch_market_data({"symbols": "BAD TICKER!@#"}, opener=fake_open)

    def test_gradient_curve_and_glow_rendering(self):
        res = studio_plot.create_plot_layer({
            "type": "area",
            "interpolation": "monotone",
            "strokeGradient": True,
            "lineMidColor": "#10b981",
            "lineEndColor": "#047857",
            "fillMidColor": "#34d399",
            "lineGlow": True,
            "dataText": "Session,Index\nMON,25200\nTUE,25400\nWED,25320\nTHU,25600\nFRI,25850",
        })
        self.assertEqual(res["status"], "ok")
        self.assertTrue(res["layer"]["plotSpec"]["strokeGradient"])
        self.assertEqual(res["layer"]["plotSpec"]["lineEndColor"], "#047857")
        self.assertTrue(res["layer"]["plotSpec"]["lineGlow"])
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "area", "lineEndColor": "not_a_color", "dataText": "x,y\n1,2\n2,3"})
        with self.assertRaises(studio_plot.PlotSpecError):
            studio_plot.render_plot({"type": "area", "strokeGradientDirection": "diagonal", "dataText": "x,y\n1,2\n2,3"})


if __name__ == "__main__":
    unittest.main()
