/**
 * UseCOS Canadian Calculators & Tools: widget logic.
 * No dependencies, no network requests, no tracking. Everything runs in the visitor's browser.
 *
 * Tax rules and provincial rates are NOT defined here. The GST/HST, paycheck and auto-loan
 * widgets read them from assets/js/usecos-engines.js, which is generated from the usecos.app
 * calculation engines (see scripts/build-wordpress-plugin.mjs in the usecos repository).
 */

(function () {
    'use strict';

    // ---------------------------------------------------------------- helpers

    function formatMoney(val, decimals) {
        if (!isFinite(val)) val = 0;
        return new Intl.NumberFormat('en-CA', {
            style: 'currency',
            currency: 'CAD',
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals
        }).format(val);
    }

    function round2(x) {
        return Math.round((x + Number.EPSILON) * 100) / 100;
    }

    function num(el, fallback) {
        var v = el ? parseFloat(el.value) : NaN;
        return isFinite(v) ? v : (fallback || 0);
    }

    function setText(el, text) {
        if (el) el.textContent = text;
    }

    function showNote(el, text) {
        if (!el) return;
        if (text) {
            el.textContent = text;
            el.removeAttribute('hidden');
        } else {
            el.textContent = '';
            el.setAttribute('hidden', '');
        }
    }

    function listen(els, fn) {
        els.forEach(function (el) {
            if (!el) return;
            el.addEventListener('input', fn);
            el.addEventListener('change', fn);
        });
    }

    function fillSelect(select, options, selected) {
        select.textContent = '';
        options.forEach(function (o) {
            var opt = document.createElement('option');
            opt.value = o.value;
            opt.textContent = o.label;
            if (o.value === selected) opt.selected = true;
            select.appendChild(opt);
        });
    }

    function engines() {
        return (typeof window !== 'undefined' && window.UseCOSEngines) ? window.UseCOSEngines : null;
    }

    // ------------------------------------------------- Canadian mortgage math

    // Canadian fixed-rate convention: interest compounds semi-annually, not in advance.
    // Effective periodic rate for f payments per year: (1 + r/2)^(2/f) - 1
    function periodicRate(annualRate, perYear) {
        return Math.pow(1 + annualRate / 2, 2 / perYear) - 1;
    }

    function levelPayment(principal, i, n) {
        if (principal <= 0 || n <= 0) return 0;
        if (i <= 0) return principal / n;
        return (principal * i) / (1 - Math.pow(1 + i, -n));
    }

    // Number of payments needed to retire `principal` with payment `p` at periodic rate `i`.
    function paymentsToPayOff(principal, i, p) {
        if (principal <= 0) return 0;
        if (i <= 0) return principal / p;
        var x = 1 - (principal * i) / p;
        return x > 0 ? -Math.log(x) / Math.log(1 + i) : Infinity;
    }

    // Total paid when a fixed payment retires the loan (last payment is the remaining balance).
    function totalPaid(principal, i, p, nPayments) {
        var full = Math.floor(nPayments + 1e-9);
        var balance = i <= 0
            ? principal - p * full
            : principal * Math.pow(1 + i, full) - p * ((Math.pow(1 + i, full) - 1) / i);
        return p * full + Math.max(0, balance) * (1 + i);
    }

    // Minimum down payment for a purchase price (federal rules in effect since 2024-12-15):
    // 5% of the first $500,000, 10% of the portion up to $1.5M, 20% from $1.5M.
    function minDownPayment(price) {
        if (price <= 0) return 0;
        if (price <= 500000) return price * 0.05;
        if (price < 1500000) return 25000 + (price - 500000) * 0.10;
        return price * 0.20;
    }

    // Pure mortgage calculation. `rate` is a percentage, `downAmount` is dollars.
    function computeMortgage(inp) {
        var price = Math.max(0, inp.price || 0);
        var rate = Math.min(25, Math.max(0, inp.rate || 0));
        var amortYears = inp.amortYears || 25;
        var freq = inp.freq || 'monthly';
        var downAmount = Math.min(price, Math.max(0, inp.downAmount || 0));
        var downPct = price > 0 ? (downAmount / price) * 100 : 0;
        var baseLoan = Math.max(0, price - downAmount);

        // Default-insurance premium (CMHC schedule) applies only below 20% down and under $1.5M.
        var insurable = price > 0 && price < 1500000 && downPct < 20;
        var cmhcRate = 0;
        if (insurable) {
            cmhcRate = downPct < 10 ? 0.04 : (downPct < 15 ? 0.031 : 0.028);
        }
        var cmhcInsurance = baseLoan * cmhcRate;
        var totalLoan = baseLoan + cmhcInsurance;

        var r = rate / 100;
        var perYear = 12;
        if (freq === 'biweekly' || freq === 'acc-biweekly') perYear = 26;
        if (freq === 'weekly') perYear = 52;

        var monthlyPayment = levelPayment(totalLoan, periodicRate(r, 12), amortYears * 12);
        var i = periodicRate(r, perYear);
        var payment;
        var nPayments;
        if (freq === 'acc-biweekly') {
            // Accelerated: half the monthly payment every two weeks (= 13 monthly payments a year).
            payment = monthlyPayment / 2;
            nPayments = paymentsToPayOff(totalLoan, i, payment);
        } else if (freq === 'monthly') {
            payment = monthlyPayment;
            nPayments = amortYears * 12;
        } else {
            payment = levelPayment(totalLoan, i, amortYears * perYear);
            nPayments = amortYears * perYear;
        }

        var interest = 0;
        var payoffYears = amortYears;
        if (totalLoan > 0 && isFinite(nPayments)) {
            interest = Math.max(0, totalPaid(totalLoan, i, payment, nPayments) - totalLoan);
            payoffYears = nPayments / perYear;
        }

        // Stress test: greater of contract rate + 2 percentage points or 5.25%.
        var qualifying = Math.max(rate + 2, 5.25);
        var stressPayment = levelPayment(totalLoan, periodicRate(qualifying / 100, 12), amortYears * 12);

        return {
            price: price, downAmount: downAmount, downPct: downPct, insurable: insurable,
            cmhcRate: cmhcRate, cmhcInsurance: cmhcInsurance, totalLoan: totalLoan,
            payment: payment, perYear: perYear, nPayments: nPayments, payoffYears: payoffYears,
            interest: interest, qualifying: qualifying, stressPayment: stressPayment,
            minDown: minDownPayment(price)
        };
    }

    function initMortgageCalculator(card) {
        var priceInput = card.querySelector('.uct-mort-price');
        var downPctInput = card.querySelector('.uct-mort-down-pct');
        var downAmtInput = card.querySelector('.uct-mort-down-amt');
        var rateInput = card.querySelector('.uct-mort-rate');
        var amortInput = card.querySelector('.uct-mort-amort');
        var freqInput = card.querySelector('.uct-mort-freq');
        var note = card.querySelector('.uct-mort-note');

        var outPayment = card.querySelector('.uct-mort-payment');
        var outPaymentSub = card.querySelector('.uct-mort-payment-sub');
        var outLoan = card.querySelector('.uct-mort-loan');
        var outCmhc = card.querySelector('.uct-mort-cmhc');
        var outCmhcSub = card.querySelector('.uct-mort-cmhc-sub');
        var outInterest = card.querySelector('.uct-mort-interest');
        var outInterestSub = card.querySelector('.uct-mort-interest-sub');
        var outStress = card.querySelector('.uct-mort-stress');
        var outStressSub = card.querySelector('.uct-mort-stress-sub');

        if (!priceInput || !downPctInput || !rateInput || !outPayment) return;

        // `source` is the field the visitor is typing in; never rewrite it while they type.
        function calculate(source) {
            var price = Math.max(0, num(priceInput));
            var downAmount;
            if (source === 'amt' && downAmtInput) {
                downAmount = Math.min(price, Math.max(0, num(downAmtInput)));
                var pct = price > 0 ? (downAmount / price) * 100 : 0;
                downPctInput.value = (Math.round(pct * 10) / 10).toString();
            } else {
                var typedPct = Math.min(100, Math.max(0, num(downPctInput)));
                downAmount = (price * typedPct) / 100;
                if (downAmtInput) downAmtInput.value = Math.round(downAmount).toString();
            }

            var amortYears = parseInt(amortInput.value, 10) || 25;
            var freq = freqInput.value || 'monthly';
            var m = computeMortgage({
                price: price, downAmount: downAmount, rate: num(rateInput),
                amortYears: amortYears, freq: freq
            });

            var perLabel = { monthly: 'per month', biweekly: 'every 2 weeks', 'acc-biweekly': 'every 2 weeks', weekly: 'per week' }[freq] || 'per month';

            setText(outPayment, formatMoney(m.payment, 2));
            setText(outPaymentSub, 'Principal + interest, ' + perLabel);
            setText(outLoan, formatMoney(m.totalLoan, 0));
            if (m.cmhcInsurance > 0) {
                setText(outCmhc, formatMoney(m.cmhcInsurance, 0));
                setText(outCmhcSub, (m.cmhcRate * 100).toFixed(2) + '% of the base loan, added to the mortgage');
            } else {
                setText(outCmhc, '$0');
                setText(outCmhcSub, price >= 1500000 ? 'Not insurable at $1.5M or more' : 'Not required at 20% down or more');
            }
            setText(outInterest, formatMoney(m.interest, 0));
            setText(outInterestSub, freq === 'acc-biweekly'
                ? 'Paid off in about ' + (Math.round(m.payoffYears * 10) / 10) + ' years'
                : 'Over ' + amortYears + ' years');
            setText(outStress, formatMoney(m.stressPayment, 2) + ' /mo');
            setText(outStressSub, 'Monthly, at ' + m.qualifying.toFixed(2) + '% qualifying rate');

            // Rules the visitor should know about, shown instead of silently producing a number.
            var messages = [];
            if (price > 0 && m.downAmount + 0.5 < m.minDown) {
                messages.push('Minimum down payment at this price is ' + formatMoney(m.minDown, 0) +
                    ' (5% of the first $500,000, 10% of the rest up to $1.5M, 20% from $1.5M). Figures below that are for illustration only.');
            }
            if (m.insurable && amortYears > 25) {
                messages.push('Insured mortgages are limited to 25-year amortization unless an exception applies (for example, some first-time buyers or new builds). Confirm with your lender.');
            }
            showNote(note, messages.join(' '));
        }

        listen([priceInput, rateInput, amortInput, freqInput], function () { calculate(); });
        listen([downPctInput], function () { calculate('pct'); });
        if (downAmtInput) listen([downAmtInput], function () { calculate('amt'); });

        calculate();
    }

    // ------------------------------------------------------------ VIN decoder

    var VIN_FORMAT = /^[A-HJ-NPR-Z0-9]{17}$/;

    var REGION_BY_FIRST_CHAR = {
        '1': 'United States', '4': 'United States', '5': 'United States',
        '2': 'Canada', '3': 'Mexico', '6': 'Australia', '7': 'New Zealand',
        '9': 'Brazil', 'J': 'Japan', 'K': 'South Korea', 'L': 'China',
        'S': 'United Kingdom', 'V': 'France / Spain', 'W': 'Germany',
        'Y': 'Sweden / Finland', 'Z': 'Italy'
    };

    // Position 10 repeats on a 30-year cycle: A-Y (no I, O, Q, U, Z) then 1-9.
    var YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY';

    var TRANSLITERATION = {
        'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8,
        'J': 1, 'K': 2, 'L': 3, 'M': 4, 'N': 5, 'P': 7, 'R': 9,
        'S': 2, 'T': 3, 'U': 4, 'V': 5, 'W': 6, 'X': 7, 'Y': 8, 'Z': 9
    };
    var WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

    function vinCheckDigit(vin) {
        var sum = 0;
        for (var i = 0; i < 17; i++) {
            var ch = vin.charAt(i);
            var val = /\d/.test(ch) ? parseInt(ch, 10) : (TRANSLITERATION[ch] || 0);
            sum += val * WEIGHTS[i];
        }
        var rem = sum % 11;
        return rem === 10 ? 'X' : String(rem);
    }

    function vinModelYear(vin, northAmerican, nowYear) {
        var code = vin.charAt(9);
        var candidates = [];
        var idx = YEAR_CODES.indexOf(code);
        if (idx >= 0) {
            candidates = [1980 + idx, 2010 + idx];
        } else if (/[1-9]/.test(code)) {
            candidates = [2000 + parseInt(code, 10), 2030 + parseInt(code, 10)];
        } else {
            return 'Not a valid model-year code (' + code + ')';
        }
        var latest = (nowYear || new Date().getFullYear()) + 1; // manufacturers build next model year early
        var plausible = candidates.filter(function (y) { return y <= latest; });
        var pick = plausible[plausible.length - 1];

        // North American cars and light trucks: letter in position 7 means 2010 or later, digit means earlier.
        if (northAmerican && idx >= 0 && plausible.length > 1) {
            pick = /[A-Z]/.test(vin.charAt(6)) ? plausible[1] : plausible[0];
            return String(pick);
        }
        return plausible.length > 1 ? pick + ' (or ' + plausible[0] + ')' : String(pick);
    }

    function initVinDecoder(card) {
        var vinInput = card.querySelector('.uct-vin-input');
        var decodeBtn = card.querySelector('.uct-vin-btn');
        var outDetails = card.querySelector('.uct-vin-details');
        var outAlert = card.querySelector('.uct-vin-alert');
        var showCredit = card.getAttribute('data-credit') === 'yes';

        if (!vinInput || !decodeBtn || !outAlert) return;

        function showAlert(kind, text) {
            outAlert.className = 'usecos-alert uct-vin-alert ' + kind;
            outAlert.textContent = text;
            outAlert.removeAttribute('hidden');
        }

        function hideDetails() {
            if (outDetails) outDetails.setAttribute('hidden', '');
        }

        function addRow(tbody, label, value, href) {
            var tr = document.createElement('tr');
            var th = document.createElement('th');
            th.scope = 'row';
            th.textContent = label;
            var td = document.createElement('td');
            if (href) {
                var a = document.createElement('a');
                a.href = href;
                a.target = '_blank';
                a.rel = 'nofollow noopener';
                a.textContent = value;
                td.appendChild(a);
            } else {
                td.textContent = value;
            }
            tr.appendChild(th);
            tr.appendChild(td);
            tbody.appendChild(tr);
        }

        function decodeVIN() {
            var vin = vinInput.value.replace(/\s+/g, '').toUpperCase();

            if (vin.length !== 17) {
                showAlert('error', 'A VIN must be exactly 17 characters (you entered ' + vin.length + ').');
                hideDetails();
                return;
            }
            if (/[IOQ]/.test(vin)) {
                showAlert('error', 'VINs never contain the letters I, O or Q (they are easily confused with 1 and 0). Check the highlighted characters on the vehicle.');
                hideDetails();
                return;
            }
            if (!VIN_FORMAT.test(vin)) {
                showAlert('error', 'A VIN can only contain the letters A-Z (except I, O, Q) and the digits 0-9.');
                hideDetails();
                return;
            }

            var first = vin.charAt(0);
            var northAmerican = /[1-5]/.test(first);
            var expected = vinCheckDigit(vin);
            var actual = vin.charAt(8);
            var valid = expected === actual;

            if (valid) {
                showAlert('success', 'Check digit passes (' + actual + '). The VIN is internally consistent. This does not prove the vehicle exists, is not stolen or has no recalls.');
            } else if (northAmerican) {
                showAlert('warning', 'Check digit mismatch (found ' + actual + ', expected ' + expected + '). North American VINs must pass this test, so this is most often a typo. Re-read the VIN from the vehicle itself, and treat a persistent mismatch as a reason to ask questions.');
            } else {
                showAlert('info', 'Check digit does not match (found ' + actual + ', expected ' + expected + '). The check digit is only required in North America, so this is not a red flag for a vehicle built elsewhere.');
            }

            if (outDetails) {
                outDetails.textContent = '';
                var tbody = document.createElement('tbody');
                addRow(tbody, 'Region of manufacture (approx.)', (REGION_BY_FIRST_CHAR[first] || 'Other / not listed') + ' (first character: ' + first + ')');
                addRow(tbody, 'Model year', vinModelYear(vin, northAmerican));
                addRow(tbody, 'Manufacturer code (WMI)', vin.substring(0, 3));
                addRow(tbody, 'Vehicle descriptor (positions 4-8)', vin.substring(3, 8));
                addRow(tbody, 'Assembly plant code', vin.charAt(10));
                addRow(tbody, 'Serial number', vin.substring(11));
                if (showCredit) {
                    addRow(tbody, 'Open recalls', 'Check US safety recalls on usecos.app', 'https://usecos.app/vin');
                }
                outDetails.appendChild(tbody);
                outDetails.removeAttribute('hidden');
            }
        }

        decodeBtn.addEventListener('click', decodeVIN);
        vinInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                decodeVIN();
            }
        });
    }

    // ----------------------------------------------------- GST / HST calculator

    var PROVINCE_NAMES = {
        AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick',
        NL: 'Newfoundland & Labrador', NT: 'Northwest Territories', NS: 'Nova Scotia',
        NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec',
        SK: 'Saskatchewan', YT: 'Yukon'
    };
    var PST_NAMES = { BC: 'PST', MB: 'RST', SK: 'PST', QC: 'QST' };

    // Rates come from the engine bundle (generated from usecos.app lib/province-data.ts).
    // fed = GST or HST collected federally; pst = separate provincial tax.
    function buildProvinces(E) {
        var out = {};
        E.provinces.forEach(function (p) {
            var isHst = p.hst > 0;
            out[p.id] = {
                id: p.id,
                name: PROVINCE_NAMES[p.id] || p.label,
                fed: isHst ? p.hst : p.gst,
                fedType: isHst ? 'HST' : 'GST',
                pst: p.pst,
                pstType: p.pst > 0 ? (PST_NAMES[p.id] || 'PST') : ''
            };
        });
        return out;
    }

    function pct(rate) {
        return String(parseFloat((rate * 100).toFixed(3))) + '%';
    }

    function provinceLabel(p) {
        var parts = [p.fedType + ' ' + pct(p.fed)];
        if (p.pst > 0) parts.push(p.pstType + ' ' + pct(p.pst));
        return p.name + ' (' + parts.join(' + ') + ')';
    }

    // Pure: amounts are rounded to the cent and the three lines always sum to the total.
    function computeGst(amount, mode, p) {
        amount = Math.max(0, amount || 0);
        var net, fed, prov, total;
        if (mode === 'reverse') {
            total = round2(amount);
            net = round2(total / (1 + p.fed + p.pst));
            fed = round2(net * p.fed);
            prov = round2(total - net - fed);
        } else {
            net = round2(amount);
            fed = round2(net * p.fed);
            prov = round2(net * p.pst);
            total = round2(net + fed + prov);
        }
        return { net: net, fed: fed, prov: prov, total: total };
    }

    function initGstCalculator(card, E) {
        var modeSelect = card.querySelector('.uct-gst-mode');
        var amountInput = card.querySelector('.uct-gst-amount');
        var provSelect = card.querySelector('.uct-gst-prov');

        var outNet = card.querySelector('.uct-gst-net');
        var outFed = card.querySelector('.uct-gst-fed');
        var outProv = card.querySelector('.uct-gst-prov-tax');
        var outTotal = card.querySelector('.uct-gst-total');

        if (!amountInput || !provSelect || !outTotal) return;

        var provinces = buildProvinces(E);
        var order = Object.keys(provinces);
        fillSelect(provSelect, order.map(function (id) {
            return { value: id, label: provinceLabel(provinces[id]) };
        }), 'ON');

        function calculate() {
            var p = provinces[provSelect.value] || provinces.ON;
            var r = computeGst(num(amountInput), modeSelect ? modeSelect.value : 'add', p);
            setText(outNet, formatMoney(r.net, 2));
            setText(outFed, formatMoney(r.fed, 2) + ' (' + p.fedType + ' ' + pct(p.fed) + ')');
            setText(outProv, p.pst > 0
                ? formatMoney(r.prov, 2) + ' (' + p.pstType + ' ' + pct(p.pst) + ')'
                : formatMoney(0, 2) + ' (none)');
            setText(outTotal, formatMoney(r.total, 2));
        }

        listen([modeSelect, amountInput, provSelect], calculate);
        calculate();
    }

    // ------------------------------------------------------ paycheck calculator

    var PERIODS_PER_YEAR = { annual: 1, monthly: 12, 'semi-monthly': 24, biweekly: 26, weekly: 52 };
    var PERIOD_LABELS = { annual: 'per year', monthly: 'per month', 'semi-monthly': 'per pay (twice a month)', biweekly: 'per pay (every 2 weeks)', weekly: 'per week' };

    // Pure wrapper around the usecos.app pay engine (E.calculateNet).
    function computePaycheck(E, inp) {
        var amount = Math.max(0, inp.amount || 0);
        var period = PERIODS_PER_YEAR[inp.period] ? inp.period : 'annual';
        if (!amount) return null;
        var annualGross = amount * PERIODS_PER_YEAR[period];
        var rrsp = Math.min(annualGross, Math.max(0, inp.rrsp || 0));
        var r = E.calculateNet(amount, 'CAN', inp.region, period, E.taxData, { retirementRRSP: rrsp });
        if (!r) return null;
        return {
            annualGross: r.annualGross,
            annualNet: r.annualNet,
            netPerPeriod: r.annualNet / PERIODS_PER_YEAR[period],
            incomeTax: r.federalTax + r.regionalTax,
            payroll: r.otherTax,
            totalDeductions: r.totalTax,
            keepPercentage: r.keepPercentage,
            quebec: inp.region === 'QC',
            rrsp: rrsp,
            period: period
        };
    }

    function initPaycheckCalculator(card, E) {
        var amountInput = card.querySelector('.uct-pay-amount');
        var periodSelect = card.querySelector('.uct-pay-period');
        var provSelect = card.querySelector('.uct-pay-prov');
        var rrspInput = card.querySelector('.uct-pay-rrsp');

        var outNetPeriod = card.querySelector('.uct-pay-net-period');
        var outNetPeriodSub = card.querySelector('.uct-pay-net-period-sub');
        var outNetYear = card.querySelector('.uct-pay-net-year');
        var outKeep = card.querySelector('.uct-pay-keep');
        var outTax = card.querySelector('.uct-pay-income-tax');
        var outPayroll = card.querySelector('.uct-pay-payroll');
        var outPayrollSub = card.querySelector('.uct-pay-payroll-sub');
        var outTotal = card.querySelector('.uct-pay-total');
        var badge = card.querySelector('.uct-pay-badge');
        var yearNote = card.querySelector('.uct-pay-year');

        if (!amountInput || !provSelect || !outNetPeriod) return;

        var regions = (E.taxData.CAN && E.taxData.CAN.regions) || [];
        fillSelect(provSelect, regions.map(function (r) { return { value: r.id, label: r.label }; }), 'ON');

        // The tax year comes from the data file, never from typed text.
        if (E.taxYear) {
            setText(badge, E.taxYear + ' tax year rules');
            setText(yearNote, 'Uses ' + E.taxYear + ' tax-year rates and thresholds built into this plugin version; update the plugin each year.');
        }

        function calculate() {
            var r = computePaycheck(E, {
                amount: num(amountInput), period: periodSelect.value, region: provSelect.value, rrsp: num(rrspInput)
            });
            if (!r) {
                [outNetPeriod, outNetYear, outTax, outPayroll, outTotal].forEach(function (el) { setText(el, formatMoney(0, 0)); });
                setText(outKeep, 'Enter a gross pay amount');
                return;
            }
            setText(outNetPeriod, formatMoney(r.netPerPeriod, 2));
            setText(outNetPeriodSub, (r.rrsp > 0 ? 'After RRSP, ' : '') + PERIOD_LABELS[r.period]);
            setText(outNetYear, formatMoney(r.annualNet, 0));
            setText(outKeep, 'You keep ' + r.keepPercentage.toFixed(1) + '% of gross');
            setText(outTax, formatMoney(r.incomeTax, 0));
            setText(outPayroll, formatMoney(r.payroll, 0));
            setText(outPayrollSub, (r.quebec ? 'QPP + EI + QPIP' : 'CPP + EI') + ', per year');
            setText(outTotal, formatMoney(r.totalDeductions, 0));
        }

        listen([amountInput, periodSelect, provSelect, rrspInput], calculate);
        calculate();
    }

    // -------------------------------------------------------- auto loan calculator

    // Pure wrapper around the usecos.app auto-loan engine (E.calculateAutoLoan).
    function computeAuto(E, inp) {
        var nonNeg = function (v) { return Math.max(0, v || 0); };
        return E.calculateAutoLoan({
            vehiclePrice: nonNeg(inp.price),
            downPayment: nonNeg(inp.down),
            tradeInValue: nonNeg(inp.trade),
            amountOwingOnTrade: nonNeg(inp.owing),
            taxRatePercent: nonNeg(inp.taxPct),
            fees: nonNeg(inp.fees),
            rebate: 0,
            annualRatePercent: nonNeg(inp.rate),
            termMonths: inp.term || 60
        });
    }

    function initAutoLoanCalculator(card, E) {
        var f = function (c) { return card.querySelector('.uct-auto-' + c); };
        var priceI = f('price'), downI = f('down'), tradeI = f('trade'), owingI = f('owing');
        var provS = f('prov'), taxI = f('tax'), feesI = f('fees'), rateI = f('rate'), termS = f('term');
        var outPayment = f('payment'), outFinanced = f('financed'), outTax = f('salestax');
        var outInterest = f('interest'), outTotal = f('total'), outInterestSub = f('interest-sub');

        if (!priceI || !provS || !outPayment) return;

        var provinces = buildProvinces(E);
        var order = Object.keys(provinces);
        fillSelect(provS, order.map(function (id) { return { value: id, label: provinces[id].name }; }), 'ON');

        function combinedPct(id) {
            var p = provinces[id] || provinces.ON;
            return parseFloat(((p.fed + p.pst) * 100).toFixed(3));
        }

        function setTaxFromProvince() {
            taxI.value = String(combinedPct(provS.value));
        }

        function calculate() {
            var r = computeAuto(E, {
                price: num(priceI), down: num(downI), trade: num(tradeI), owing: num(owingI),
                taxPct: num(taxI), fees: num(feesI), rate: num(rateI), term: parseInt(termS.value, 10)
            });
            setText(outPayment, formatMoney(r.monthlyPayment, 2));
            setText(outFinanced, formatMoney(r.amountFinanced, 0));
            setText(outTax, formatMoney(r.salesTax, 0));
            setText(outInterest, formatMoney(r.totalInterest, 0));
            setText(outInterestSub, 'Over ' + (parseInt(termS.value, 10) || 60) + ' months');
            setText(outTotal, formatMoney(r.totalCostBeforeResale, 0));
        }

        provS.addEventListener('change', function () { setTaxFromProvince(); calculate(); });
        listen([priceI, downI, tradeI, owingI, taxI, feesI, rateI, termS], calculate);

        setTaxFromProvince();
        calculate();
    }

    // ------------------------------------------------------------- suite (tabs)

    function initSuite(card) {
        var tabs = Array.prototype.slice.call(card.querySelectorAll('[role="tab"]'));
        if (!tabs.length) return;

        function select(tab, focus) {
            tabs.forEach(function (t) {
                var on = t === tab;
                t.setAttribute('aria-selected', on ? 'true' : 'false');
                t.setAttribute('tabindex', on ? '0' : '-1');
                var panel = document.getElementById(t.getAttribute('aria-controls'));
                if (panel) {
                    if (on) panel.removeAttribute('hidden'); else panel.setAttribute('hidden', '');
                }
            });
            if (focus) tab.focus();
        }

        tabs.forEach(function (tab, i) {
            tab.addEventListener('click', function () { select(tab, false); });
            tab.addEventListener('keydown', function (e) {
                var next = null;
                if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
                else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
                else if (e.key === 'Home') next = tabs[0];
                else if (e.key === 'End') next = tabs[tabs.length - 1];
                if (next) {
                    e.preventDefault();
                    select(next, true);
                }
            });
        });
    }

    // ------------------------------------------------------------------- boot

    function each(selector, fn) {
        Array.prototype.forEach.call(document.querySelectorAll(selector), fn);
    }

    // Widgets that need the generated engine bundle. Safe to call repeatedly.
    function initEngineWidgets(final) {
        var E = engines();
        var groups = [
            ['.usecos-gst-widget', initGstCalculator],
            ['.usecos-paycheck-widget', initPaycheckCalculator],
            ['.usecos-auto-widget', initAutoLoanCalculator]
        ];
        groups.forEach(function (g) {
            each(g[0], function (card) {
                if (card.getAttribute('data-uct-ready') === '1') return;
                if (!E) {
                    if (final !== true) return; // the bundle may still be on its way
                    var results = card.querySelector('.usecos-results-grid');
                    if (results) results.textContent = 'Calculator data failed to load. Please reload the page.';
                    return;
                }
                card.setAttribute('data-uct-ready', '1');
                g[1](card, E);
            });
        });
    }

    function boot() {
        each('.usecos-mortgage-widget', initMortgageCalculator);
        each('.usecos-vin-widget', initVinDecoder);
        each('.usecos-suite', initSuite);
        initEngineWidgets(false);
    }

    var api = {
        computeMortgage: computeMortgage,
        minDownPayment: minDownPayment,
        vinCheckDigit: vinCheckDigit,
        vinModelYear: vinModelYear,
        buildProvinces: buildProvinces,
        computeGst: computeGst,
        computePaycheck: computePaycheck,
        computeAuto: computeAuto
    };

    if (typeof module === 'object' && module.exports) {
        // Node (the usecos repository's tests): export the pure functions, touch no DOM.
        module.exports = api;
    } else if (typeof document !== 'undefined') {
        // Script loads in the footer and may be deferred by optimisation plugins, so DOMContentLoaded
        // may already be past.
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', boot);
        } else {
            boot();
        }
        // If the engine bundle arrived late, retry once everything has loaded.
        window.addEventListener('load', function () { initEngineWidgets(true); });
    }
})();
