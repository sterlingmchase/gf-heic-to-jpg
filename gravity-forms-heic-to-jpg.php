<?php
/*
Plugin Name: Gravity Forms HEIC to JPG Converter
Plugin URI: https://github.com/sterlingmchase/gf-heic-to-jpg
Description: Converts HEIC photos selected in standard single-file Gravity Forms fields to JPEG.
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

add_action( 'gform_enqueue_scripts', function ( $form ) {
    foreach ( $form['fields'] as $field ) {
        if ( 'fileupload' === $field->type && empty( $field->multipleFiles ) ) {
            wp_enqueue_script( 'gf-heic-decoder', 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js', array(), null, true );
            wp_enqueue_script( 'gf-heic-to-jpg', plugins_url( 'assets/js/heic-to-jpg.js', __FILE__ ), array( 'gf-heic-decoder' ), '1.0.3', true );
            break;
        }
    }
} );
