<?php
/*
Plugin Name: Gravity Forms HEIC to JPG Converter
Plugin URI: https://github.com/sterlingmchase/gf-heic-to-jpg
Description: Converts HEIC photos to JPEG before uploading through Gravity Forms.
Version: 1.0.3
Author: Sterling Chase
Author URI: https://frontierwp.com
License: GPLv2 or later
*/

defined( 'ABSPATH' ) || exit;

if ( ! class_exists( 'GitHub_Updater' ) ) {
    require_once __DIR__ . '/includes/class-github-updater.php';
}
new GitHub_Updater( __FILE__, 'sterlingmchase', 'gf-heic-to-jpg' );

// Mark compatible uploaders without changing Plupload's validation or transport.
add_filter( 'gform_plupload_settings', function ( $settings, $form_id, $field ) {
    if ( empty( $settings['container'] ) ) {
        return $settings;
    }
    $extensions = preg_split( '/[\s,]+/', strtolower( (string) ( $field->allowedExtensions ?? '' ) ), -1, PREG_SPLIT_NO_EMPTY );
    if ( ! $extensions || in_array( 'jpg', $extensions, true ) ) {
        $settings['gf_vars']['gf_heic_to_jpg'] = true;
    }
    return $settings;
}, 10, 3 );

add_action( 'gform_enqueue_scripts', function ( $form ) {
    foreach ( $form['fields'] as $field ) {
        if ( 'fileupload' === $field->type ) {
            wp_enqueue_script( 'gf-heic-to-jpg', plugins_url( 'assets/js/heic-to-jpg.js', __FILE__ ), array(), filemtime( __DIR__ . '/assets/js/heic-to-jpg.js' ), true );
            wp_enqueue_style( 'gf-heic-to-jpg', plugins_url( 'assets/css/heic-to-jpg.css', __FILE__ ), array(), filemtime( __DIR__ . '/assets/css/heic-to-jpg.css' ) );
            break;
        }
    }
} );
