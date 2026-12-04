import * as migration_20261204_220000_product_showcase from './20261204_220000_product_showcase';
import * as migration_20261104_173711_initial_uuid from './20261104_173711_initial_uuid';
import * as migration_20261105_200823_ecommerce_conversion from './20261105_200823_ecommerce_conversion';
import * as migration_20261119_212625_testimonials from './20261119_212625_testimonials';
import * as migration_20261123_210000_storage_object_key from './20261123_210000_storage_object_key';
import * as migration_20261123_210100_media_prefix from './20261123_210100_media_prefix';
import * as migration_20261124_120000_promo_show_on_product from './20261124_120000_promo_show_on_product';
import * as migration_20261130_222414_product_videos from './20261130_222414_product_videos';
import * as migration_20261130_223216_offer_copy from './20261130_223216_offer_copy';
import * as migration_20261130_224900_faqs from './20261130_224900_faqs';
import * as migration_20261203_203642_review_audio from './20261203_203642_review_audio';

export const migrations = [
  {
    up: migration_20261104_173711_initial_uuid.up,
    down: migration_20261104_173711_initial_uuid.down,
    name: '20261104_173711_initial_uuid',
  },
  {
    up: migration_20261105_200823_ecommerce_conversion.up,
    down: migration_20261105_200823_ecommerce_conversion.down,
    name: '20261105_200823_ecommerce_conversion',
  },
  {
    up: migration_20261119_212625_testimonials.up,
    down: migration_20261119_212625_testimonials.down,
    name: '20261119_212625_testimonials',
  },
  {
    up: migration_20261123_210000_storage_object_key.up,
    down: migration_20261123_210000_storage_object_key.down,
    name: '20261123_210000_storage_object_key',
  },
  {
    up: migration_20261123_210100_media_prefix.up,
    down: migration_20261123_210100_media_prefix.down,
    name: '20261123_210100_media_prefix',
  },
  {
    up: migration_20261124_120000_promo_show_on_product.up,
    down: migration_20261124_120000_promo_show_on_product.down,
    name: '20261124_120000_promo_show_on_product',
  },
  {
    up: migration_20261130_222414_product_videos.up,
    down: migration_20261130_222414_product_videos.down,
    name: '20261130_222414_product_videos',
  },
  {
    up: migration_20261130_223216_offer_copy.up,
    down: migration_20261130_223216_offer_copy.down,
    name: '20261130_223216_offer_copy',
  },
  {
    up: migration_20261130_224900_faqs.up,
    down: migration_20261130_224900_faqs.down,
    name: '20261130_224900_faqs',
  },
  {
    up: migration_20261203_203642_review_audio.up,
    down: migration_20261203_203642_review_audio.down,
    name: '20261203_203642_review_audio'
  },
  { up: migration_20261204_220000_product_showcase.up, down: migration_20261204_220000_product_showcase.down, name: '20261204_220000_product_showcase' },
];
