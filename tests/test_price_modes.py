"""Shared Bitcoin price contract, executed by Chrome without Node."""
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tools.widgets.browser_driver import Browser

class PriceModes(unittest.TestCase):
    def test_shared_price_modes_and_precedence(self):
        source=(ROOT/'__partials/widgets/_shared/zzx-price.js').read_text(encoding='utf-8')
        with Browser() as browser:
            browser.execute('''window.__priceMode='off';
              Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:()=>window.__priceMode}});''')
            browser.execute(source)
            result=browser.execute('''
              let checks=0;const equal=(actual,expected,label)=>{
                if(actual!==expected)throw new Error(label+': '+JSON.stringify(actual));checks++;
              };
              const price=window.ZZXPrice;
              const data=n=>({unweighted_price_usd:n,national_bpi:{US:{weighted_price_usd:n+100}},
                global_bpi:{weighted_price_usd:n+200},updated_at:new Date().toISOString()});
              equal(price.current(data(90000)).price_usd,90000,'raw price');
              window.ZZXBPISelection={priceUsd:90000,weightingMode:'off'};
              equal(price.current(data(91000)).price_usd,91000,'fresh snapshot precedence');
              window.__priceMode='bpi';equal(price.current(data(91000)).price_usd,91100,'local weighting');
              equal(price.current(null),null,'unweighted cache cannot be relabeled');
              window.__priceMode='global-bpi';equal(price.current(data(91000)).price_usd,91200,'global weighting');
              price.setPriceSet({raw_price_usd:100000,bpi_weighted_price_usd:100100,global_bpi_weighted_price_usd:100200});
              equal(price.current(data(91000)).price_usd,100200,'BitAvg authority');
              window.__priceMode='off';equal(price.current(data(91000)).price_usd,100000,'raw canonical price');
              return checks;''')
        self.assertEqual(result,7)
if __name__=='__main__':unittest.main()
