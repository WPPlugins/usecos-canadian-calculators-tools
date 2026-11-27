<?php
/**
 * Plugin Name: UseCOS Canadian Calculators & Tools
 * Plugin URI: https://usecos.app/widgets
 * Description: Canadian mortgage, VIN check-digit, paycheck, GST/HST and auto-loan calculators for WordPress, individually or as one tabbed hub. Runs 100% in the visitor's browser: no external requests, no ads, no tracking cookies.
 * Version: 1.0.0
 * Requires at least: 5.8
 * Requires PHP: 7.4
 * Author: UseCOS Research & Engineering
 * Author URI: https://usecos.app
 * License: GPL v2 or later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: usecos-canadian-calculators-tools
 */

if (!defined('ABSPATH')) {
    exit; // Exit if accessed directly
}

if (!defined('USECOS_TOOLS_VERSION')) {
    define('USECOS_TOOLS_VERSION', '1.0.0');
}

/**
 * Tool metadata (titles, tab labels, structured-data sources) lives in templates/tools.json so the
 * widget HTML, the tool list and the preview in the usecos repository share one definition.
 *
 * @return array{order:string[],tools:array<string,array>}
 */
function usecos_tools_config() {
    static $config = null;

    if ($config === null) {
        $file = plugin_dir_path(__FILE__) . 'templates/tools.json';
        $raw = is_readable($file) ? file_get_contents($file) : '';
        $decoded = json_decode($raw, true);
        $config = array(
            'order' => (is_array($decoded) && isset($decoded['order']) && is_array($decoded['order'])) ? $decoded['order'] : array(),
            'tools' => (is_array($decoded) && isset($decoded['tools']) && is_array($decoded['tools'])) ? $decoded['tools'] : array(),
        );
    }

    return $config;
}

/**
 * Tools that read tax rules from the generated engine bundle.
 */
function usecos_tools_needing_engines() {
    return array('paycheck', 'gst', 'auto');
}

/**
 * Cache-busting version for an asset: the plugin version plus a short hash of the file itself.
 * The engines bundle carries a tax year's rules, so a rebuilt file must never be served from a
 * browser or page-cache copy of the previous one, even if the plugin version was not bumped.
 */
function usecos_tools_asset_version($relative_path) {
    $file = plugin_dir_path(__FILE__) . $relative_path;
    $hash = is_readable($file) ? md5_file($file) : false;

    return $hash ? USECOS_TOOLS_VERSION . '.' . substr($hash, 0, 8) : USECOS_TOOLS_VERSION;
}

/**
 * Register front-end assets. They are only enqueued when a shortcode actually renders.
 */
add_action('wp_enqueue_scripts', 'usecos_enqueue_assets');
function usecos_enqueue_assets() {
    wp_register_style(
        'usecos-tools-css',
        plugins_url('assets/css/usecos-tools.css', __FILE__),
        array(),
        usecos_tools_asset_version('assets/css/usecos-tools.css')
    );

    wp_register_script(
        'usecos-engines-js',
        plugins_url('assets/js/usecos-engines.js', __FILE__),
        array(),
        usecos_tools_asset_version('assets/js/usecos-engines.js'),
        true
    );

    wp_register_script(
        'usecos-tools-js',
        plugins_url('assets/js/usecos-tools.js', __FILE__),
        array(),
        usecos_tools_asset_version('assets/js/usecos-tools.js'),
        true
    );
}

/**
 * Enqueue the assets a page needs. The engine bundle (tax rules) is only loaded when one of the
 * tools that uses it is on the page, and is made a dependency so it always runs first.
 *
 * @param string[] $tools Tool keys being rendered.
 */
function usecos_tools_enqueue($tools) {
    if (!wp_style_is('usecos-tools-css', 'registered')) {
        usecos_enqueue_assets();
    }

    wp_enqueue_style('usecos-tools-css');

    if (array_intersect($tools, usecos_tools_needing_engines())) {
        wp_enqueue_script('usecos-engines-js');

        $scripts = wp_scripts();
        if (isset($scripts->registered['usecos-tools-js']) && !in_array('usecos-engines-js', $scripts->registered['usecos-tools-js']->deps, true)) {
            $scripts->registered['usecos-tools-js']->deps[] = 'usecos-engines-js';
        }
    }

    wp_enqueue_script('usecos-tools-js');
}

/**
 * Register Admin Settings / Instructions Page
 */
add_action('admin_menu', 'usecos_add_admin_menu');
function usecos_add_admin_menu() {
    add_options_page(
        __('UseCOS Canadian Tools', 'usecos-canadian-calculators-tools'),
        __('UseCOS Tools', 'usecos-canadian-calculators-tools'),
        'manage_options',
        'usecos-canadian-tools',
        'usecos_render_admin_page'
    );
}

/**
 * Add Settings Link on Plugin Page
 */
add_filter('plugin_action_links_' . plugin_basename(__FILE__), 'usecos_plugin_action_links');
function usecos_plugin_action_links($links) {
    $settings_link = '<a href="' . esc_url(admin_url('options-general.php?page=usecos-canadian-tools')) . '">' . esc_html__('Shortcode Guide', 'usecos-canadian-calculators-tools') . '</a>';
    array_unshift($links, $settings_link);
    return $links;
}

/**
 * Normalise the attributes shared by every shortcode.
 *
 * @return array{theme_class:string,title:string,credit:bool}
 */
function usecos_tools_parse_atts($atts, $tag, $default_title) {
    $a = shortcode_atts(array(
        'theme'  => 'light',
        'title'  => $default_title,
        'credit' => 'no',
    ), $atts, $tag);

    return array(
        'theme_class' => (strtolower($a['theme']) === 'dark') ? 'usecos-dark' : 'usecos-light',
        'title'       => sanitize_text_field($a['title']),
        'credit'      => in_array(strtolower($a['credit']), array('yes', 'true', '1', 'on'), true),
    );
}

/**
 * Optional "Calculator by usecos.app" credit. Off unless the site owner opts in with credit="yes".
 * The link is rel="nofollow" so it never passes ranking signals from the host site.
 */
function usecos_get_attribution_html($tool_path, $tool_label) {
    return '<div class="usecos-attribution">'
        . '<span>' . esc_html__('Calculator by', 'usecos-canadian-calculators-tools') . '</span>'
        . '<a href="' . esc_url('https://usecos.app/' . $tool_path) . '" target="_blank" rel="nofollow noopener" class="usecos-brand-link">'
        . '<span class="usecos-brand-logo-text">use<span class="usecos-brand-gradient-text">cos.app</span></span>'
        . '<span>· ' . esc_html($tool_label) . '</span>'
        . '</a></div>';
}

/**
 * Widget body for one tool, from templates/<tool>.html. Placeholders are plain text swaps; every
 * value inserted is escaped here.
 */
function usecos_tools_body($tool, $uid, $title) {
    static $cache = array();

    $config = usecos_tools_config();
    if (!isset($config['tools'][$tool])) {
        return '';
    }

    if (!isset($cache[$tool])) {
        $file = plugin_dir_path(__FILE__) . 'templates/' . $tool . '.html';
        $cache[$tool] = is_readable($file) ? file_get_contents($file) : '';
    }

    return strtr($cache[$tool], array(
        '{{uid}}'       => esc_attr($uid),
        '{{title}}'     => esc_html($title),
        '{{vin_value}}' => '',
    ));
}

/**
 * JSON-LD for a tool, printed at most once per page even if the shortcode is used repeatedly.
 * Disable entirely with: add_filter('usecos_tools_output_schema', '__return_false');
 */
function usecos_tools_schema_script($tool) {
    static $printed = array();

    $config = usecos_tools_config();
    if (!isset($config['tools'][$tool]['schema']) || isset($printed[$tool])) {
        return '';
    }
    if (!apply_filters('usecos_tools_output_schema', true, $tool)) {
        return '';
    }
    $printed[$tool] = true;

    $def = $config['tools'][$tool]['schema'];

    $schema = array(
        '@context'            => 'https://schema.org',
        '@type'               => 'SoftwareApplication',
        'name'                => $def['name'],
        'applicationCategory' => $def['category'],
        'operatingSystem'     => 'Web',
        'offers'              => array(
            '@type'         => 'Offer',
            'price'         => '0',
            'priceCurrency' => 'CAD',
        ),
        'author'              => array(
            '@type' => 'Organization',
            'name'  => 'UseCOS Research & Engineering',
            'url'   => 'https://usecos.app/authors/usecos-research-engineering',
        ),
    );

    if (!empty($def['citations'])) {
        $schema['citation'] = array();
        foreach ($def['citations'] as $c) {
            $schema['citation'][] = array(
                '@type' => 'CreativeWork',
                'name'  => $c['name'],
                'url'   => $c['url'],
            );
        }
    }

    return wp_get_inline_script_tag(
        wp_json_encode($schema, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP),
        array('type' => 'application/ld+json')
    );
}

/**
 * Render a single tool as its own card.
 */
function usecos_tools_render_single($tool, $atts, $tag) {
    $config = usecos_tools_config();
    if (!isset($config['tools'][$tool])) {
        return '';
    }
    $def = $config['tools'][$tool];

    usecos_tools_enqueue(array($tool));

    $opts = usecos_tools_parse_atts($atts, $tag, $def['title']);
    $uid = wp_unique_id('uct-');

    $html = usecos_tools_schema_script($tool);
    $html .= '<div class="usecos-tool-card usecos-' . esc_attr($tool) . '-widget ' . esc_attr($opts['theme_class']) . '" data-credit="' . ($opts['credit'] ? 'yes' : 'no') . '">';
    $html .= usecos_tools_body($tool, $uid, $opts['title']);
    if ($opts['credit']) {
        $html .= usecos_get_attribution_html($def['creditPath'], $def['creditLabel']);
    }
    $html .= '</div>';

    return $html;
}

/**
 * Shortcodes: [usecos_mortgage], [usecos_vin], [usecos_paycheck], [usecos_gst], [usecos_auto]
 * Attributes: theme="light|dark", title="...", credit="yes|no" (default no).
 */
function usecos_mortgage_shortcode($atts) {
    return usecos_tools_render_single('mortgage', $atts, 'usecos_mortgage');
}
add_shortcode('usecos_mortgage', 'usecos_mortgage_shortcode');

function usecos_vin_shortcode($atts) {
    return usecos_tools_render_single('vin', $atts, 'usecos_vin');
}
add_shortcode('usecos_vin', 'usecos_vin_shortcode');

function usecos_paycheck_shortcode($atts) {
    return usecos_tools_render_single('paycheck', $atts, 'usecos_paycheck');
}
add_shortcode('usecos_paycheck', 'usecos_paycheck_shortcode');

function usecos_gst_shortcode($atts) {
    return usecos_tools_render_single('gst', $atts, 'usecos_gst');
}
add_shortcode('usecos_gst', 'usecos_gst_shortcode');

function usecos_auto_shortcode($atts) {
    return usecos_tools_render_single('auto', $atts, 'usecos_auto');
}
add_shortcode('usecos_auto', 'usecos_auto_shortcode');

/**
 * Shortcode: [usecos_suite] tabbed hub holding several tools in one card.
 * Attributes: theme, title, credit, and tools="mortgage,vin,paycheck,gst,auto" (default: all, in that order).
 */
function usecos_suite_shortcode($atts) {
    $config = usecos_tools_config();

    $a = shortcode_atts(array(
        'theme'  => 'light',
        'title'  => 'Canadian Calculators',
        'credit' => 'no',
        'tools'  => implode(',', $config['order']),
    ), $atts, 'usecos_suite');

    $opts = usecos_tools_parse_atts($a, 'usecos_suite', 'Canadian Calculators');

    // Only known tools, in the order requested, each at most once.
    $requested = array_map('trim', explode(',', strtolower($a['tools'])));
    $tools = array();
    foreach ($requested as $key) {
        if (isset($config['tools'][$key]) && !in_array($key, $tools, true)) {
            $tools[] = $key;
        }
    }
    if (!$tools) {
        $tools = $config['order'];
    }

    usecos_tools_enqueue($tools);

    $suite_id = wp_unique_id('uct-suite-');

    $html = '';
    foreach ($tools as $tool) {
        $html .= usecos_tools_schema_script($tool);
    }

    $html .= '<div class="usecos-tool-card usecos-suite ' . esc_attr($opts['theme_class']) . '" data-credit="' . ($opts['credit'] ? 'yes' : 'no') . '">';
    $html .= '<div class="usecos-suite-head"><h3 class="usecos-tool-title">' . esc_html($opts['title']) . '</h3></div>';

    $html .= '<div class="usecos-tabs" role="tablist" aria-label="' . esc_attr($opts['title']) . '">';
    foreach ($tools as $i => $tool) {
        $selected = ($i === 0);
        $html .= '<button type="button" role="tab" class="usecos-tab" id="' . esc_attr($suite_id . '-tab-' . $tool) . '"'
            . ' aria-controls="' . esc_attr($suite_id . '-panel-' . $tool) . '"'
            . ' aria-selected="' . ($selected ? 'true' : 'false') . '"'
            . ' tabindex="' . ($selected ? '0' : '-1') . '">'
            . esc_html($config['tools'][$tool]['tab']) . '</button>';
    }
    $html .= '</div>';

    foreach ($tools as $i => $tool) {
        $def = $config['tools'][$tool];
        $html .= '<div class="usecos-suite-panel usecos-' . esc_attr($tool) . '-widget" role="tabpanel"'
            . ' id="' . esc_attr($suite_id . '-panel-' . $tool) . '"'
            . ' aria-labelledby="' . esc_attr($suite_id . '-tab-' . $tool) . '"'
            . ' data-credit="' . ($opts['credit'] ? 'yes' : 'no') . '"'
            . ($i === 0 ? '' : ' hidden') . '>';
        $html .= usecos_tools_body($tool, wp_unique_id('uct-'), $def['title']);
        $html .= '</div>';
    }

    if ($opts['credit']) {
        $html .= usecos_get_attribution_html('tools', 'All Canadian Tools');
    }
    $html .= '</div>';

    return $html;
}
add_shortcode('usecos_suite', 'usecos_suite_shortcode');

/**
 * Render Admin Instructions Page
 */
function usecos_render_admin_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $allowed_code = array('code' => array());
    ?>
    <div class="wrap">
        <h1><?php echo esc_html__('UseCOS Canadian Calculators & Tools: Shortcode Guide', 'usecos-canadian-calculators-tools'); ?></h1>
        <p><?php echo esc_html__('Embed Canadian mortgage, VIN, paycheck, GST/HST and auto-loan calculators on any page, post, or widget area, individually or as one tabbed hub. Calculations run in the visitor\'s browser with no external API calls.', 'usecos-canadian-calculators-tools'); ?></p>

        <div style="background:#fff; border:1px solid #ccd0d4; border-radius:8px; padding:20px; max-width:860px; margin-top:20px;">
            <h2><?php echo esc_html__('Available Shortcodes', 'usecos-canadian-calculators-tools'); ?></h2>
            <table class="widefat fixed striped">
                <thead>
                    <tr>
                        <th style="width:28%; font-weight:600;"><?php echo esc_html__('Tool', 'usecos-canadian-calculators-tools'); ?></th>
                        <th style="width:32%; font-weight:600;"><?php echo esc_html__('Shortcode', 'usecos-canadian-calculators-tools'); ?></th>
                        <th style="width:40%; font-weight:600;"><?php echo esc_html__('What it does', 'usecos-canadian-calculators-tools'); ?></th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td><strong><?php echo esc_html__('All-in-one hub', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_suite]</code></td>
                        <td><?php echo wp_kses(__('All five tools as tabs in one card. Choose a subset with <code>tools="mortgage,gst"</code>.', 'usecos-canadian-calculators-tools'), $allowed_code); ?></td>
                    </tr>
                    <tr>
                        <td><strong><?php echo esc_html__('Mortgage Calculator', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_mortgage]</code></td>
                        <td><?php echo esc_html__('Payment, default-insurance premium and stress-test payment, with semi-annual compounding.', 'usecos-canadian-calculators-tools'); ?></td>
                    </tr>
                    <tr>
                        <td><strong><?php echo esc_html__('VIN Decoder & Check-Digit Validator', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_vin]</code></td>
                        <td><?php echo esc_html__('Validates the 17-character VIN structure and check digit; decodes region, model year and plant.', 'usecos-canadian-calculators-tools'); ?></td>
                    </tr>
                    <tr>
                        <td><strong><?php echo esc_html__('Paycheck Calculator', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_paycheck]</code></td>
                        <td><?php echo esc_html__('Take-home pay after income tax, CPP/QPP and EI/QPIP, for every province and territory.', 'usecos-canadian-calculators-tools'); ?></td>
                    </tr>
                    <tr>
                        <td><strong><?php echo esc_html__('GST / HST Calculator', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_gst]</code></td>
                        <td><?php echo esc_html__('Adds tax to a subtotal or removes it from a receipt total, for all 13 provinces and territories.', 'usecos-canadian-calculators-tools'); ?></td>
                    </tr>
                    <tr>
                        <td><strong><?php echo esc_html__('Auto Loan Calculator', 'usecos-canadian-calculators-tools'); ?></strong></td>
                        <td><code>[usecos_auto]</code></td>
                        <td><?php echo esc_html__('Monthly payment, sales tax and total interest, with trade-in and amount owing on it.', 'usecos-canadian-calculators-tools'); ?></td>
                    </tr>
                </tbody>
            </table>

            <h3 style="margin-top:24px;"><?php echo esc_html__('Shortcode Attributes', 'usecos-canadian-calculators-tools'); ?></h3>
            <ul style="list-style:disc; margin-left:20px;">
                <li><?php echo wp_kses(__('<code>theme="light"</code> (default) or <code>theme="dark"</code> to match dark-themed sites.', 'usecos-canadian-calculators-tools'), $allowed_code); ?></li>
                <li><?php echo wp_kses(__('<code>title="..."</code>: optional custom heading text.', 'usecos-canadian-calculators-tools'), $allowed_code); ?></li>
                <li><?php echo wp_kses(__('<code>credit="yes"</code>: optionally show a small "Calculator by usecos.app" link under the widget. Off by default; the link is <code>rel="nofollow"</code>.', 'usecos-canadian-calculators-tools'), $allowed_code); ?></li>
                <li><?php echo wp_kses(__('<code>tools="..."</code> (<code>[usecos_suite]</code> only): comma-separated tool keys, in the tab order you want.', 'usecos-canadian-calculators-tools'), $allowed_code); ?></li>
            </ul>

            <h3 style="margin-top:24px;"><?php echo esc_html__('Tax rules and updates', 'usecos-canadian-calculators-tools'); ?></h3>
            <p style="color:#64748b; font-size:13px; line-height:1.6;">
                <?php echo esc_html__('Provincial sales-tax rates and the income-tax, CPP and EI rules are built into this plugin version (assets/js/usecos-engines.js) and carry the tax year they were built for. Tax rules change, so keep the plugin updated.', 'usecos-canadian-calculators-tools'); ?>
            </p>

            <h3 style="margin-top:24px;"><?php echo esc_html__('Structured data', 'usecos-canadian-calculators-tools'); ?></h3>
            <p style="color:#64748b; font-size:13px; line-height:1.6;">
                <?php echo esc_html__('Each tool prints one SoftwareApplication JSON-LD block per page, naming the tool and the primary sources behind it. It describes the tool to search engines but does not by itself earn rich results. To switch it off:', 'usecos-canadian-calculators-tools'); ?>
                <br />
                <code>add_filter( 'usecos_tools_output_schema', '__return_false' );</code>
            </p>
            <p style="color:#64748b; font-size:13px; line-height:1.6;">
                <?php echo esc_html__('Estimates only. These tools do not replace advice from your lender, the CRA, your province, or a vehicle history report.', 'usecos-canadian-calculators-tools'); ?>
                <?php echo esc_html__('Documentation:', 'usecos-canadian-calculators-tools'); ?> <a href="https://usecos.app/widgets" target="_blank" rel="noopener">https://usecos.app/widgets</a>
            </p>
        </div>
    </div>
    <?php
}
