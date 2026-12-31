import assert from 'node:assert/strict';
import test from 'node:test';
import { canShowTerraReview } from '../../lib/story/terraReview';

test('Terra review art requires the local build switch and loopback or one exact configured host and port', () => {
  const original = process.env;
  const preview = new URL('http://192.168.1.199:3644/story');
  const loopback = new URL('http://127.0.0.1:3658/story');
  try {
    process.env = { ...original, NEXT_PUBLIC_LOCAL_TERRA_ART: '0', NEXT_PUBLIC_LOCAL_TERRA_LAN_HOST: preview.host };
    assert.equal(canShowTerraReview(preview), false);
    assert.equal(canShowTerraReview(loopback), false);
    process.env.NEXT_PUBLIC_LOCAL_TERRA_ART = '1';
    assert.equal(canShowTerraReview(), false);
    assert.equal(canShowTerraReview(loopback), true);
    assert.equal(canShowTerraReview(new URL('http://localhost')), true);
    assert.equal(canShowTerraReview(new URL('http://[::1]:3644')), true);
    assert.equal(canShowTerraReview(preview), true);
    for (const host of ['192.168.1.198:3644', '192.168.1.199:3658', '192.168.1.199', '192.168.1.199.example:3644']) {
      assert.equal(canShowTerraReview(new URL('http://' + host)), false, host);
    }
    delete process.env.NEXT_PUBLIC_LOCAL_TERRA_LAN_HOST;
    assert.equal(canShowTerraReview(preview), false);
    assert.equal(canShowTerraReview(loopback), true);
  } finally {
    process.env = original;
  }
});
