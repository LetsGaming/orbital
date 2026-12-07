# Troubleshooting

## An instance is offline

1. Open the Pi-hole URL in a browser tab. If that fails, check the network.
2. Check the URL, for example `http://192.168.1.100` or `http://pi.hole:8080`, without `/admin`.
3. Click **Test** in Settings and read the message.
4. Open the browser developer tools and look for CORS or mixed content errors. See the Deployment page.

## "Pi-hole v5 is not supported"

The entry comes from an old version of Orbital or from an old export. Upgrade that Pi-hole to v6, then edit the entry and enter the web password.

## Login fails

- Enter the web password of the Pi-hole, not an old v5 API token.
- If you changed the password on the Pi-hole, edit the instance.
- Pi-hole limits the number of API sessions. If it reports that no seats are free, wait for old sessions to expire.

## The query log is empty

- Check that your devices use the Pi-hole for DNS.
- Check the instance, status and search filters.
- Run `pihole status` on the Pi-hole.

## Hardware values are missing

Orbital hides values that Pi-hole does not report. VMs and containers often have no temperature sensor.

## A gravity update reports a timeout

Orbital waits 120 seconds. Check the result in the Pi-hole web interface.

## "Saved instances are damaged"

Orbital could not read some or all of the stored instances. The original text is in browser storage under `orbital_instances_corrupt`. It contains your passwords. Copy what you need, then add the instances again or import a config export. **Clear All Data** removes the copy.

If the message says that the backup failed, Orbital does not save changes, so that the original stays. Free browser storage and reload.

## A page gives 404 after a reload

The web server has no SPA fallback. See the Deployment page.

## Instances are gone after a browser restart

The browser deleted the site data. Allow the Orbital site to keep data. Import a config export to restore the instances.
