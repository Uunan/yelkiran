<?php
// Local PHP development server. Serve only the game and its two endpoints.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (is_string($path) && preg_match('~^/(?:index\.html|style\.css|wing\.svg|(?:js|vendor)/[a-z.]+\.js|api/(?:scores|state)\.php)?$~D', $path)) {
    return false;
}
http_response_code(404);
