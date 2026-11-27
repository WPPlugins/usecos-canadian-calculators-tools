=== UseCOS Canadian Calculators & Tools ===
Contributors: usecos
Tags: mortgage calculator, canadian mortgage, paycheck calculator, gst calculator, vin decoder
Requires at least: 5.8
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Canadian mortgage, paycheck, GST/HST, auto-loan and VIN calculators for WordPress, one at a time or as a tabbed hub. No ads, no tracking.

== Description ==

**UseCOS Canadian Calculators & Tools** adds five calculators built for Canadian sites: mortgage brokers, realtors, car bloggers, career and personal-finance blogs, and accounting or small-business sites. Use one shortcode per tool, or `[usecos_suite]` to put them all in one tabbed card.

Everything runs in the visitor's browser with plain JavaScript. Nothing a visitor types (prices, pay, rates, VINs) is sent to any server, and the plugin loads no third-party scripts, fonts or iframes.

= Shortcodes =

* `[usecos_suite]` - all five tools as tabs in one card. Choose a subset and order with `tools="mortgage,gst"`.
* `[usecos_mortgage]` - Canadian mortgage calculator.
  * Interest compounds semi-annually, not in advance, the Canadian fixed-rate convention.
  * Monthly, accelerated bi-weekly, standard bi-weekly and weekly payments. Accelerated bi-weekly shows the earlier payoff.
  * Default-insurance premium using the CMHC premium schedule (below 20% down, purchase price under $1.5M).
  * Minimum down-payment check (5% of the first $500,000, 10% of the rest up to $1.5M, 20% from $1.5M).
  * Stress-test payment at the greater of the contract rate plus 2 percentage points or 5.25%.
* `[usecos_paycheck]` - take-home pay for every province and territory: federal and provincial income tax, CPP/QPP, EI/QPIP, and the Ontario surtax and health premium. Salary or per-pay-period amounts, optional RRSP contribution.
* `[usecos_gst]` - GST/HST and provincial sales tax for all 13 provinces and territories. Add tax to a subtotal or remove it from a receipt total; amounts are rounded to the cent and always sum to the total.
* `[usecos_auto]` - auto-loan monthly payment, sales tax and total interest, with trade-in value and the amount still owing on it.
* `[usecos_vin]` - VIN decoder and check-digit validator.
  * Validates the 17-character format (no I, O or Q) and the position-9 check digit (49 CFR Part 565).
  * Decodes region of manufacture, manufacturer code, model year and plant code.
  * A check-digit mismatch is flagged as a likely typo for North American VINs, and treated as informational for vehicles built elsewhere.
  * This is a structure check, not a vehicle history report: it does not show recalls, liens, accidents or theft status.

= Shortcode attributes =

* `theme="light"` (default) or `theme="dark"`
* `title="..."` custom heading
* `credit="yes"` shows a small "Calculator by usecos.app" link under the widget. Off by default. The link is `rel="nofollow"`.
* `tools="..."` (`[usecos_suite]` only) comma-separated tool keys in the tab order you want: `mortgage`, `vin`, `paycheck`, `gst`, `auto`.

= Tax rules and updates =

Provincial sales-tax rates and the income-tax, CPP and EI rules are not typed into the plugin by hand. They are generated from the calculation engines and tax data used on usecos.app, and the paycheck calculator shows the tax year of the build. Tax rules change every year, so keep the plugin updated; the rates in an old copy will be out of date.

= Structured data =

Each calculator prints one SoftwareApplication JSON-LD block per page (even if the shortcode is used repeatedly), naming the tool and the primary sources it is based on. It describes the tool but does not by itself earn rich results. Turn it off with:

`add_filter( 'usecos_tools_output_schema', '__return_false' );`

= Privacy =

The plugin sets no cookies, stores nothing in the database, and makes no external requests. The optional credit and the VIN "open recalls" link (shown only with `credit="yes"`) are ordinary links that open usecos.app only if the visitor clicks them.

= Limits =

These are estimates. They do not replace a lender's quote, advice from the CRA or your province, a payroll provider, or a vehicle history report. The paycheck calculator assumes a single employee claiming only the basic personal amount with employment income only. Vehicle sales-tax rules vary by province and sale, so the auto-loan tax rate is editable.

= Source =

`assets/js/usecos-engines.js` is generated, unminified, from the usecos.app calculation engines and tax data. The widget markup is in `templates/`.

== Installation ==

1. Upload the `usecos-canadian-tools` folder to `/wp-content/plugins/`, or upload the `.zip` through **Plugins > Add New > Upload Plugin**.
2. Activate the plugin through the **Plugins** menu.
3. Add a shortcode (for example `[usecos_suite]` or `[usecos_mortgage]`) to any page, post or widget block.
4. Optional: **Settings > UseCOS Tools** lists the shortcodes and attributes.

== Frequently Asked Questions ==

= How do I use dark mode? =
Add `theme="dark"`, for example `[usecos_suite theme="dark"]`.

= Are calculations done on an external server? =
No. Everything runs in the visitor's browser.

= Why semi-annual compounding? =
Canadian fixed-rate mortgages are conventionally quoted with interest compounding semi-annually, not in advance (see section 6 of the Interest Act). Many generic calculators use US-style monthly compounding, which gives a slightly different payment.

= Does the plugin show a link to usecos.app? =
Only if you add `credit="yes"`. It is off by default.

= Can I show only some of the tools in the hub? =
Yes: `[usecos_suite tools="paycheck,gst"]`.

== Screenshots ==

1. The tabbed hub on a WordPress page.
2. Paycheck calculator.
3. Mortgage calculator.

== Changelog ==

= 1.0.0 =
* Initial release: `[usecos_suite]`, `[usecos_mortgage]`, `[usecos_paycheck]`, `[usecos_gst]`, `[usecos_auto]` and `[usecos_vin]`.
